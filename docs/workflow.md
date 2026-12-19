# This repo's workflow rules

This repo's rules for each of the `canopy` plugin's workflow skills (`plugin/skills/`), read with the skill. The skill
holds the steps every repo shares; a section here holds only what the skill can't know about this repo (its tools,
paths and lock), and wins where the two differ. A skill with no section here follows `CLAUDE.md` and the skill alone.

A lesson from a retro goes in the skill when it holds for any repo, and here when it rests on this repo's tools
(`CLAUDE.md` → *Where things go*). Sprint 5.28 (2026-12-18, #164) moved every rule here that held for any repo into
the skills and `plugin/reference/conventions.md`; its sprint file's Log has the review, rule by rule.

## Every skill

- **Sprint ids are `<phase>.<n>`** (maintainer, 2026-12-11, sprint 5.15): this repo numbers no follow-ups, so it uses none of the skills'
  deeper ids (`2.4.1`). A follow-up is the next sprint in its phase, and a task promoted to a sprint renames its
  branch to `sprint-<phase>.<n>-<slug>`, after asking.
- **The check** is `pnpm check`, **the gate** `pnpm ci:report` (`CLAUDE.md` → *Toolchain*; 2026-12-18, sprint 5.28). A change to packaging
  (`electron-builder.yml`, `electron.vite.config.ts`, `build/`, `scripts/`, or a dependency) also runs `pnpm dist`
  and `pnpm e2e:packaged` before its PR.
- **Files every branch adds to**, which each boundary gives an owner or an order (maintainer, 2026-12-06 to 2026-12-17:
  sprints 4.2 and 5.1, the batches of 2026-12-14 and 2026-12-17):
  - `src/shared/api.ts`, `src/preload/index.ts` and `src/main/index.ts`: each branch adds its calls in a block of
    its own, commented with its sprint or task, at the end of `CanopyApi`, of `CHANNELS` and of the preload's object,
    and its imports in one place in `main/index.ts`; the second to merge keeps both blocks.
  - `src/renderer/src/styles.css`: a branch's rules beside the rules of the component it changes, its `:root`
    variables beside their kin; two branches styling one component are a chain.
  - `e2e/` and its helpers (`e2e/app.ts`), and the e2e fake `claude` (`e2e/fake-agent/`).
  - The e1 harness's check lists, `tools/e1-harness/src/checks.ts`, `checks-run.ts`, `checks.test.ts` and
    `checks.fixture.json`: one owner in a batch, or an order the boundaries name; a block "of its own" at the end of
    all four still conflicted twice.
- **A UI change is looked at in the built app** before it is called done or handed over (`CLAUDE.md` → *Working
  together*), by a task's `close` and a sprint's alike (sprint 5.23, 2026-12-12).
- **Canopy is dark only, so a plan asks for dark screenshots only** (maintainer, 2026-12-13, T2-35); a light theme is in the roadmap's
  Deferred.
- **Decision records are the ADRs** in `docs/adr/`, `README.md` its index; a sprint file's Close lists them under
  *Decisions recorded*, which older sprint files call *ADRs written* (sprint 5.23, 2026-12-12).

## batch

- **The train's gate is `pnpm ci:report --train`** (sprint 5.18, 2026-12-12), run by the lead once Canopy has built the train: it
  runs on the train's commit as the plain `ci:report` runs on a branch's head, posts its status to every train
  branch's pushed head, naming the train, and refuses when a branch's head on `origin` moved since the build.
- **The lock** (maintainer, 2026-12-12 and 2026-12-13) is `/tmp/canopy-batch-<n>.lock`, `<n>` the batch's, named in every start prompt; every `pnpm check`,
  `test`, `typecheck`, `lint`, `e2e`, `build` or `dist`, every `vitest` run, the built app's launch and the lead's
  `ci:report --train` go through it (`lockf -k /tmp/canopy-batch-<n>.lock <command>`). In the fourth batch of
  2026-12-13, 28 busy loops beside six workers' checks took the load average past 100 and logged the laptop out.
- **The trial's type check at each *ready*** (2026-12-18, T5-153) is `pnpm typecheck` on the chained trial's last
  step, exported to a fresh temporary folder, not a worktree: `git archive <step> | tar -x -C <folder>`, then in it
  `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm typecheck`, each through the lock, and the folder
  deleted after. About 15 s in all, and it fails on a planted type error (T5-157's trial). In the batch of
  2026-12-18, T7-52's removed `BatchDeps.realpath` broke T7-51's test with no text conflict.
- **A worker's close** (maintainer, 2026-12-14 to 2026-12-17; conventions, *A worker's close in a batch*) is `pnpm typecheck`, `pnpm lint`,
  `pnpm exec prettier --check` and `pnpm exec vitest related --run` on every file it changed, then the e2e specs its
  boundary names (`pnpm e2e e2e/<name>.spec.ts`, no `--`); never `pnpm check`, `ci:report` or `ci:local`. A change to
  `vitest.config.ts` runs the whole unit suite. Linux has no local run since T4-88 (2026-12-18, #274): a change that
  may behave differently there (a shell script, the hook transport, a socket's close, a CLI's output read) says so in
  its PR. A Markdown-only commit after its passed check runs `pnpm exec prettier --check` on the changed files.
- **When Canopy looks wrong in a batch** (T4-21, T5-74), `pnpm transcript <data folder>` prints each session's prompts, answers and
  waiting questions (`CLAUDE.md` → *A manual check*).
- **The lead stays in the main checkout on `main`**, which the maintainer's `pnpm dev` serves, and keeps its
  `plan-<date>` branch in a worktree of its own, named to Canopy with `train` `own` (sprint 5.22, 2026-12-12).
- **This repo's batches start with *Semi-auto* ticked** (maintainer, 2026-12-13), the repo's own mode in
  Canopy's *Settings*.
- **A sprint in a batch that changes skills checks before its merge** `/canopy:sprint-resume` on its own branch and a
  read of each changed skill in a session started with `claude --plugin-dir <its worktree>/plugin` (maintainer, 2026-12-12, T5-49); a check
  that needs the built app goes in the batch's manual-check row.
- **The batch's manual-check row is a watched walk** (maintainer, 2026-12-18, sprint 4.5): walked after the whole batch
  is on `main`, in one `pnpm dist` build of it, with the lead watching it as *sprint-close*'s *A watched walk* says.
- **A Canopy text that looks wrong is checked against `main` before it becomes a row** (2026-12-19, T5-169): the
  lead runs in the maintainer's `pnpm dev` Canopy, whose main process keeps the code it started with, so its notices
  can predate fixes already on `main`. `git grep` the words on `origin/main`; when they're gone there, the finding is
  the running Canopy's age, not a fault. T5-169's *semi-auto* cleanup words were T5-154's, fixed a batch earlier.
- **The retro** (maintainer, 2026-12-12) is measured against the [batch-flow brief](research/briefs/batch-flow-design-brief.md)'s *Success
  measures*: time from the last *ready* to the last merge, full gate runs, messages per task, asks, false notices. It
  goes in `docs/batches/<date>.md`, one file per batch, written as public (no personal data, no local paths), and its
  follow-up rows are added by the lead on `main`.

## sprint-close

- **The gate is `pnpm ci:report`, run once, on the work, before the close** (maintainer, 2026-12-09 and 2026-12-12, T4-8, T5-27): the work pushed to the
  draft PR, `gate` `running`, and `pnpm ci:report` on the pushed head with a clean tree, which posts the
  `ci:local (macOS)` status (its `ci:local (Linux)` went in T4-88, 2026-12-18). Once it passes, the close is written
  with the status and its time in **Tests**, committed and pushed, and `pnpm ci:report` run on it again: it is
  Markdown only, so the script runs `pnpm check` alone and posts the status naming the close's tree. Then
  `gh pr ready`.
- **A PR from a branch of this repo starts no GitHub job** (maintainer, 2026-12-05; `CLAUDE.md` → *Toolchain*): `gh pr checks <n>` shows the
  status, and green means it passed on the head commit. A run on demand is `gh workflow run CI`, `pnpm check` only.
- **A skills sprint's fresh read** (maintainer, 2026-12-12, sprint 5.23) passes `--plugin-dir <worktree>/plugin` and
  `--model claude-haiku-5-5`, under `env -u` for each `CANOPY_*` variable.
- **A watched walk** (maintainer, 2026-12-18, sprint 4.5; the skill's step 5) uses `pnpm walk` (`tools/walk/`):
  - **The page:** the walk's steps in a `steps.json` (each step's `id`, `sec`, `do`, `cmd`, `see`, `look` and
    `check`: `says`, what Claude reads, and `pass` and `fail`, patterns over the watcher's lines), then
    `pnpm walk page <steps.json> <out folder>`, which checks them and writes `index.html` (the template,
    `tools/walk/page/`), `logic.js` and `steps.json`, published together as one private artifact with
    `publish_files` and given `db` and `assets` with `declare_capabilities`. The user's marks are `steps/<id>`, Claude's
    `claude/<id>` (`status` `watching`, `pass`, `fail` or `look`; `evidence`; `shot`, an asset id from
    `upload_asset`), the stop `walk/failure` (`step`, `what`, `cause`; the user's `choice` clears it) and a notice
    `walk/notice` (`text`), each written by Claude with `db_write`. A walk continued from an earlier page republishes
    that artifact from the template with the same step ids, so its marks stay.
  - **The window:** `pnpm walk launch <data folder>` (in a batch, through its lock), run in the background: the
    `pnpm dist` build shown, on a data folder under the system's temporary folder (it refuses any other), with
    `CANOPY_USER_DATA_DIR` that folder and without `ELECTRON_RENDERER_URL`, any other `CANOPY_*` or Claude Code's own
    variables. Its first line names its read server on
    `127.0.0.1`: `GET /sessions`, `/text?selector=<css>` and `/screenshot`, nothing else. Its shown window takes the
    user's real keys as a Terminal launch does, ⌘, and ⌘. included, and ⌘Esc arrives as neither (sprint 4.5's
    opening trial).
  - **The events:** `pnpm walk watch <data folder> --steps <steps.json> --marks <marks.json> --from <first step's id>`
    under the Monitor tool, one line per new row of `activity/*.jsonl` (a turn's end, a call, a Window row; a turn's
    start is its transcript's prompt), status in `messages.json`, field of `batch.json`, transcript event of
    `sessions.json`'s sessions and Canopy's own, and `HEAD` or branch change of each repo and worktree; a `step` line
    names the next open step a line passes or fails, which Claude checks before it marks it. `--marks` is the page's
    data, `{ "steps": {…}, "claude": {…} }`, which Claude saves after each `db_write` of a mark and each `db_list` of
    the user's, so a `step` line names the page's next open step, once until its mark changes (T4-82, 2026-12-18);
    `--steps` without it exits 2. At the Monitor's expiry it runs again with `--since <HH:MM of its last line>`.
    **The Monitor runs the watch with nothing after it** (T4-96, 2026-12-19): no `| grep` or other filter. In
    Claude Code's shell `grep` is its own ugrep, which held each burst's last line until the next one came, even with
    `--line-buffered`: T4-89's lines reached the walk up to 10 minutes late, while the watch itself had printed them at
    once. `pnpm walk` writes no warning a filter would drop.
    **A step that wants a `(queued mid-turn)` line asks for a turn with tool calls** (reads or a command), with the
    second prompt typed while one runs (T4-96, 2026-12-19): a prompt typed during a turn with none waits for its end
    and runs as a turn of its own, a plain `prompt` line, as T4-89's step E1 found.
  - **A stop:** `walk/failure` written, `pnpm walk notify "<step and what failed>"`, and the chat message.
  - **A step's text fixed mid-walk:** `db_list` of `steps`, `claude` and `walk` saved to a scratch file, `steps.json`
    edited and republished alone (`publish_files` with only it), the lists read again and compared, then
    `walk/notice` and the chat say what changed.
  - **The walk's end keeps its evidence** (T4-91, 2026-12-19): before the data folder goes, a copy of its
    `batch.json` and `activity/` (no transcripts: they carry local paths and private text) goes in the walk's scratch
    folder, kept until its follow-ups are fixed, so a fix's fixture is cut from the real files. T4-81's folder was
    removed first, and T4-82's fixtures were rebuilt from the watch's printed lines.
- **Licence notices in the build** (maintainer, 2026-12-06, sprint 2.5): for each piece of third-party code the sprint adds,
  `pnpm exec electron-vite build`, and `out/` still contains its notice (`CLAUDE.md` → *Third-party code*).

## task

- **The gate** is the same as a sprint's, and comes before the done row (maintainer, 2026-12-12, T5-27): the work pushed to the draft PR,
  `pnpm ci:report` on that head, and only once its status passes, the 🟢 row and its Changelog line committed and
  pushed on `pnpm check` alone (`gate` with `kind: check`), then `gh pr ready`.

## worktree

- **Install** with `pnpm install --frozen-lockfile` in each new worktree; pnpm's store is shared, so it's fast.
  **In Canopy, `.canopy/setup.sh` is that install** (maintainer, 2026-12-12, T5-32): worktrees started through
  `start_sessions` get it from the repo's setup script. **Canopy copies the main folder's `.env*` itself**
  (maintainer, 2026-12-12, T5-45; copies since T5-54; ADR 0009 amended): every worktree it makes gets a copy of each
  top-level `.env*` that git ignores there, before the setup script runs, so the script makes none. **And no
  `.claude/settings.local.json`** (maintainer, 2026-12-18, T5-140): Claude Code reads the main folder's from a
  worktree and saves its rules there (`pnpm e1 checks`' `worktree-rules`). A worktree made by hand gets the same from
  `/canopy:worktree`.
- **Side by side:** `pnpm e2e` and a launch by hand use a temporary data folder and a hidden window (`CLAUDE.md` →
  *Never touch the maintainer's own Canopy*), so several worktrees run them at once. Never `pnpm dev`.

# Canopy

A local, open-source desktop app for running several Claude Code sessions in parallel from one window: a session
list with status lights, and a light workspace (Claude's terminal, files, git, shell) for the selected session. The
design is in [`docs/research/briefs/canopy-design-brief.md`](docs/research/briefs/canopy-design-brief.md); read it
before changing what Canopy does or how the project is run.

**This repo is public.** Write every committed line — code, docs, sprint logs, commit messages — as something
strangers will read. No personal data, no paths from the maintainer's machine, no names of private projects.
**A fixture cut from a real run keeps only the fields the code reads** (maintainer, 2026-12-06, sprint 2.7 retro):
hook payloads and status line JSON carry local folder and transcript paths.

## Repo map

| Path | What |
|---|---|
| `docs/roadmap.md` | **Single source of truth** for the plan: phases, Execution queue, sprints, Tasks, Changelog |
| `docs/sprints/phase-<n>/sprint-<n>.<m>-<slug>.md` | One file per sprint. `_template.md` is the shape |
| `docs/adr/` | Architecture decision records. `README.md` is the index and says when to write one |
| `docs/research/briefs/` | Design briefs from `/canopy:interview` |
| `docs/plan-format.md` | The plan format Canopy reads (ADR 0018); this repo's roadmap and sprint files follow it |
| `docs/workflow.md` | This repo's own rules for each workflow skill (sprint 5.16), read with the skill |
| `plugin/` | Canopy's workflow plugin (sprint 5.3): the plan-keeping steps as generic skills, shipped in the app and passed to a repo's sessions with `--plugin-dir` when it turns *Workflow plugin* on. This repo's workflow too (*Workflow* below) |
| `src/` | The Electron app: `main/` (process, PTYs, hook socket; agents in `main/agents/<agent>/`; the session API's socket and tools in `main/api/`, ADR 0021), `preload/`, `renderer/` (React), `shared/` (ADR 0007) |
| `e2e/` | End-to-end test of the built app (`pnpm e2e`), with a fake `claude` in `e2e/fake-agent/` |
| `tools/e1-harness/` | The status-detection harness (`pnpm e1`), a regression check after Claude Code upgrades |
| `tools/screenshots/` | The README's screenshots, from the hidden built app and the fake `claude` (`pnpm screenshots`); rerun when the window's look changes |
| `tools/walk/` | A watched walk's tools (`pnpm walk launch`, `watch`, `page`, `notify`, sprint 4.5): the check Canopy shown and read, one line per event it leaves behind, and the walk page's template |
| `tools/transcript/` | Each session of a check's data folder with its prompts, answers, tool calls and any question still waiting, read-only from Claude Code's transcripts (`pnpm transcript <data folder>`, T5-74) |
| `.github/` | CI, issue and PR templates |

## Where things go

- **One-off task** → a row in its phase's Tasks table (`/canopy:task`). Link the GitHub issue if there is one.
- **More than ~2 steps, or needs a running log** → a sprint (`/canopy:sprint-plan`, `/canopy:sprint-start`).
- **A hard-to-reverse or cross-cutting technical decision** (a dependency, a process boundary, a data format, a
  protocol, a security rule) → an ADR, written in the sprint that makes it.
- **A decision-dense change to what Canopy is** → `/canopy:interview` first, then a brief.
- **Bugs and requests from others** → GitHub Issues. They become roadmap rows only when the maintainer schedules them.
- **What happened** goes in once, by the plugin's recording rules (`plugin/reference/conventions.md` → *Recording what
  happened*; the follow-ups brief, sprint 5.27): a row holds current state, the Changelog the history, and an event
  outside a skill is written with `/canopy:record`. **A bug class** (a kind of fault that came back) → a row in the
  roadmap's `## Problems` with its guard row, its follow-ups naming it in `Source` as `class <slug>`. **A Changelog
  entry past the newest 25** → `docs/changelog-archive.md`, moved by the lead at each batch's close.
- **A change to the workflow** goes where it holds (maintainer, 2026-12-11, sprint 5.16): a step or lesson that
  holds for any repo in the plugin's skill in `plugin/skills/`, in the user's words, without this repo's names or
  dates; one that rests on this repo's tools or rules in `docs/workflow.md`, under its skill, dated. The skills stay
  free of this repo's own rules.
- **No Claude Code auto-memory** (maintainer, 2026-12-09): never write memories, not even notes on how to work with
  the maintainer. A rule worth keeping goes in this file or `docs/workflow.md`, and a project fact in the repo, where
  contributors can see them.

## Workflow

The workflow is the `canopy` plugin's skills (`plugin/skills/`, sprint 5.16), typed as `/canopy:<name>`: this repo's
*Workflow plugin* is on in Canopy, and outside Canopy a session starts with `claude --plugin-dir plugin`. This repo's
own rules for each skill are in [`docs/workflow.md`](docs/workflow.md), read with the skill; where they differ, that
file wins.

## Branches, worktrees and commits

- **Every sprint runs on its own branch** `sprint-<phase>.<n>-<slug>`, cut from `main` by `/canopy:sprint-start`, and
  reaches `main` through a pull request the maintainer merges.
- **A task worked in its own worktree runs on a branch** `task-t<phase>-<n>-<slug>`, cut by `/canopy:worktree`, and
  reaches `main` through a PR the same way (maintainer, 2026-12-07). It edits only its own roadmap row.
- **Planning in its own worktree runs on a branch** `plan-<date>` (maintainer, 2026-12-10): briefs
  (`/canopy:interview`), sprint files (`/canopy:sprint-plan`) and their roadmap rows, no code. It reaches `main` through
  a PR with a merge commit; all Markdown, so `pnpm check` is its gate and `pnpm ci:report` isn't needed.
- **Merge style** (maintainer, 2026-12-04, sprint 0.1 close): **sprint and task PRs get a merge commit** (tasks:
  maintainer, 2026-12-07), which keeps their commits — written as logical commits per plan area — on `main`;
  **contributor PRs are squashed** into one commit.
  Either way the PR title becomes the commit title, so it follows the commit format. Rebase merging is off.
- **In Canopy, a batch's merge order is Canopy's** (ADR 0023, sprint 5.7), and **a lead's batch merges as a train**
  (ADR 0024, sprint 5.18): one local commit of `origin/main` with each branch in order, the lead's `plan-<date>` last
  (`refs/canopy/train/main`), gated once, then merged in that order with a fetch after each and no regate. The
  maintainer still confirms the merge, but as a full-auto batch allows. The steps are `/canopy:batch`; reading every
  open branch, *merged when its PR is*, each branch's own roadmap rows and the lead's alone in a batch are in the
  plugin's `conventions.md` (sprint 5.28).
- **Commits:** Claude commits — on any branch, `main` included — **when the maintainer asks**, and otherwise leaves
  changes uncommitted. `/canopy:commit-message` drafts the message. Prefixes are in `CONTRIBUTING.md`. End commit
  messages with the Co-Authored-By line the harness specifies. **A worker in a lead's batch commits with no ask**
  (maintainer, 2026-12-12, T5-47, sprint 5.23): the batch's start *Confirm* covers its commits (the batch-flow brief's
  decision 7).
- **Push, open PRs and merge them only when the maintainer asks** (maintainer, 2026-12-04). Merge with the style above
  (`gh pr merge --merge` for a sprint or task PR, `--squash` for a contributor's), after CI is green. Never merge on your own,
  but through Canopy's `merge` as a full-auto batch's lead, which the user's choice of *Full-auto* at the batch's start
  allows (ADR 0024 amended, sprint 7.4).
  **A worker in a lead's batch pushes its own branch and opens its draft PR with no ask**, under the same *Confirm*
  (T5-47); merging, deleting a branch and removing a worktree still wait for the maintainer.
- **Before asking to bring `main` in, trial-merge it, and fetch again right before the merge** (maintainer,
  2026-12-10 and 2026-12-11, sprints 5.7 and 5.12; `/canopy:sprint-close`, step 2): 5.12's approved merge took in #77
  too, which landed between the trial and the merge, with two conflicts no one had named. **For a train, Canopy's
  build is the trial** (sprint 5.18). **A change to what a shared type's fields mean greps every open branch** for
  code that builds one (sprint 5.13; conventions): 5.14 built items from a keyed id that 5.13 had made bare.
- Never stash, discard, reset or force-push the maintainer's work without asking (conventions, *Rules every skill
  keeps*).

## Product rules (from the brief — changing one needs an ADR or a brief amendment)

- **Never modify the user's Claude Code settings** (`~/.claude/settings.json`). Canopy passes its hooks per session
  (ADR 0003).
- **Read Claude Code's own files read-only, and only what an ADR names** — today the `status` and `sessionId` of
  `~/.claude/sessions/<pid>.json` (ADR 0003), and the `statusLine` key and `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` of the
  user's and the folder's settings files (ADR 0011; the second since T2-26). Never the `.key` files beside them.
  **A session's inbox is posted to, never read from** (ADR 0022, sprint 5.6): one line in the shape Claude Code's own
  `SendMessage` writes, and never its messaging token.
- **The window reads and writes the user's files only as ADRs 0013 and 0014 allow** (maintainer, 2026-12-05, sprint
  2.2 retro; writing, sprint 2.3): it names a session and a path inside its folder, never a folder or an absolute
  path, checked again in main; *Changes* reads only what main listed. Each new kind of read or write is a named
  `CanopyApi` call with its own check, never a path passed through. Writes never replace a file changed on disk
  without asking, and delete only to the Trash after main asks.
- **Settings run only what ADR 0015 names** (maintainer, 2026-12-06, sprint 2.4 retro): the chosen editor, when the
  user clicks *Open in…* or ⌘-clicks a file outside the session's folder in a terminal (ADR 0019), `claude` with
  extra arguments its adapter checked and **a repo's permission mode** (sprint 7.5: `--permission-mode`, only
  `manual`, `acceptEdits` or `auto`, checked in main and by the adapter, after the extra arguments; never written to
  Claude Code's settings), **a repo's *Ask with options*** (T5-116: on by default, the adapter's own fixed line by
  `--append-system-prompt`, a user's own such flag kept after it in the one flag; main takes only a listed repo and a
  boolean; never written to the repo's files or Claude Code's settings), **Canopy's own session's *Ask with options***
  (T5-120: the same line, by an app-wide setting on by default; main takes only a boolean), and a repo's setup script, which the user turned on for that repo, once in
  each worktree Canopy makes (sprint 5.2), **only in the version the user trusted** (T5-63): a file that changed
  since runs nothing until the user, shown the change in the *Setup* tab, picks *Run once*, *Trust this version* or
  *Skip*, or trusts it on the repo's settings page, which runs nothing there (sprint 5.26); one trust runs every
  *Setup* tab of that repo waiting on the same text. **An ask's first command, which the user confirmed, is `claude`'s own prompt
  argument** (sprint 5.21): last, after a `--`, at its first launch only, never one bare word, and with a setup script
  only once it passed. Never through a shell; every value is checked in main before it's saved
  or used. **Canopy's sessions get `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`** (sprint 7.1), for the task hooks *Fly* reads,
  unless *Claude* → *Task tools* is *Use when present*; a value in the user's own environment always passes unchanged.
  **The first-run checks run only what ADR 0015 names** (sprint 4.3), while no repo is listed or on *Check
  again*: `claude --version` and `claude auth status --json` (its `loggedIn` only), `git --version` of a git that
  isn't macOS's `/usr/bin/git` shim, `xcode-select -p` and its folder's own git, and `gh --version` with its update
  check and telemetry off; nothing is installed, and a fix is text the user copies. **Reading a repo's issues runs only what ADR 0020 names** (sprint 5.8): the user's own `gh` or `glab`,
  with fixed arguments and the repo built from `origin`, once that repo's *Issues* is on; never a token read. The
  same CLI, the same way, checks whether a branch's pull request merged, for a session's `remove_worktree` (ADR 0020
  amended, sprint 5.11), and merges a full-auto batch's passed train for its lead's `merge` (sprint 7.4).
- **A session's dialog is answered from *Fly* only with the user's choice** (ADR 0026, sprint 7.2). Canopy's one
  synchronous hook, `PermissionRequest`'s answering hook, gets a reply only for the exact request the user answered
  in the window, built by the adapter, and otherwise none; it carries the session's API secret, checked in main. A rule
  it applies lasts for the session and is never written to a settings file, and no answer switches a session to auto
  or bypass mode. **A full-auto lead's proposal answers nothing** (ADR 0027, sprint 7.4): it shows on the card, the
  user answers, and Canopy counts the two in `shadow.json`, with no text of the request. **A card's prompt is typed into its session and sent with Enter**, at most 8 KiB, only while the
  session waits for a prompt, and confirmed by its `UserPromptSubmit`.
- **Links from the terminals open only as ADR 0019 allows** (maintainer, 2026-12-07, sprint 2.9 close): the window
  sends the text it found, never a resolved path; main sends `http` and `https` URLs to the browser, paths inside the
  session's folder to *Files*' own calls, and an existing regular file outside it to the editor. A drop types paths
  and reads nothing.
- **Sessions ask Canopy only through the session API** (ADR 0021, sprint 5.4): every session Canopy starts gets its
  MCP server, and a caller is the session its secret names. A read tool returns only what the sidebar and *Plans*
  already show. A session's `--settings` allows the read tools and `message`, and denies Claude Code's own
  `SendMessage` and `ListAgents`. **`gate` and `merge_after` are allowed too** (ADR 0023, sprint 5.7): each records
  a fact about the caller's own branch and refuses any other, and none merges anything. **So are `show` and
  `rename_session`** (ADR 0021 amended, sprint 5.11): a link the user opens only by a click, checked in main, and the
  caller's own name. **A session's request to Canopy acts only after the user confirms it in the window**, whatever
  Claude's permission mode (plans brief, decision 12): `start_session`, `remove_worktree` (the safe case only, ADR
  0005) and `end_session` are never in the allow list, and each waits as an ask for the user's *Confirm*; nor are
  their batches, `start_sessions`, `remove_worktrees` and `end_sessions` (ADR 0021 amended, sprint 5.17), one ask
  with a row per entry. An ask's first command is sent only after that *Confirm*, once setup passed. **A new tool is
  named in the server's `initialize` instructions (`src/main/api/protocol.ts`) and in this rule by the sprint that adds
  it** (maintainer, 2026-12-11, sprint 5.17 retro): 5.17's three batch tools reached neither until its close. **So is
  `train`** (ADR 0024, sprint 5.18): it reads a repo's train, and lets its lead rebuild it, build a part, drop a
  branch, or name its own `plan-*` branch in any of the repo's worktrees (`own`, sprint 5.22); it writes only the
  train's ref and Canopy's data, and merges nothing. **Its `adopt` (T5-59) waits for the user's *Confirm*** (sprint
  5.24), though `train` is allowed: it makes an ask with the lead's boundary and the branch's place, and only the
  confirmed ask adds the open sprint or task branch to the batch and sends its session the boundary and Canopy's
  rules. **A semi-auto batch's lead's asks about its own batch run with no *Confirm*** (ADR 0024 amended, sprint 7.6):
  its worktrees' removal in ADR 0005's safe case, ending its sessions, a worker's restart in its worktree, and
  `adopt`, as ADR 0024 lists, because the user ticked *Semi-auto for this batch* on its confirmed start; the batch's
  start, a new item's start, the merge and every other session's ask still wait. **So are `merge` and `propose` for a
  full-auto batch's lead** (ADR 0027, sprint 7.4), on the allow list and refused to any other caller and in any other
  mode: `merge` merges its passed, unchanged train through the user's own `gh` or `glab`; `propose` puts an answer on
  a worker's card that the adapter's screen let through, and answers nothing.
  **Canopy's own session belongs to no repo** (ADR 0021 amended, sprint 7.3): it reads every repo, asks only
  `start_session(s)` in a repo it names, each waiting for the *Confirm* as above, and is refused the tools of a repo's
  own sessions and its lead. **It starts a lead and never is one** (ADR 0024 amended): only a session of the repo
  joins its batch or becomes its lead. **A message is information, not a request**
  (ADR 0022, sprint 5.6; sessions brief, decision 6): one between sessions of one repo is delivered, one from another
  repo reaches its receiver only after the user's *Deliver* in the window, and one for a closed session waits for the
  user's choice on reopening it. The inbox a session reports is kept in memory. **Canopy's own session's messages go
  both ways with no *Deliver***, and **the loop guard** holds the next message between two sessions that woke each
  other 3 times with no turn of the user's, until the user's *Deliver* or turn (ADR 0022 amended, sprint 7.3); a repo's
  lead and a worker of its own batch, either way, only after 10 (maintainer, 2026-12-17, T5-131). The app's own
  notices are signed *the Canopy app*, which no one can answer.
- **Nothing leaves the user's machine.** No telemetry, no network calls except those the user asks for (e.g. git push),
  and a repo's open issues, read through the user's own `gh` or `glab` while *Plans* shows, once its *Issues* setting
  is on (ADR 0020), as is a branch's merged pull request when a session asks to remove its worktree, and the user's
  own `git push --delete` of a removed worktree's merged branch on `origin`, on its own tick in that ask (ADR 0005,
  T5-56), or of a merged copy on `origin` of a new worktree's branch, on its own tick in a start's ask (sprint 5.24),
  each only for a copy merged as last fetched, and a full-auto batch's merge of its own pull requests through the
  user's `gh` or `glab` (ADR 0020 amended, sprint 7.4). **A CLI Canopy runs makes no call of its own** (maintainer, 2026-12-09,
  sprint 5.8 retro): its update checks and telemetry are turned off in its environment, and a trial checks it calls
  nothing else. `glab` checked gitlab.com for a new version on every run until `GLAB_CHECK_UPDATE=false`.
- **Never destroy user work.** No `git worktree remove --force`, `rm -rf`, `reset --hard` or branch deletion without
  the user's explicit yes in the UI; worktree removal follows ADR 0005. A batch's *Semi-auto* tick, which names it, is that yes
  for the batch's merged worktrees and branches (sprint 7.6).
- **Claude first, behind an adapter** (ADR 0004). Agent-specific code lives in its adapter.
- **Third-party code:** MIT, Apache-2.0, BSD and ISC code may be reused with its license notice kept. Never copy code
  from AGPL, GPL, ELv2 or other copyleft or source-available projects (e.g. Claude Squad, Superset/Paradev) — read
  them for ideas only. **The notice reaches the built app too** (maintainer, 2026-12-06, sprint 2.5 retro): it goes
  in a `/*! @license …` comment, which the minifier keeps, and `out/` is checked to contain it. A plain comment was
  dropped from 2.5's build until the close caught it.

## Toolchain

- Node (see `.nvmrc`) and pnpm (pinned in `package.json` → `packageManager`).
- `pnpm check` = typecheck + lint + format check + tests; CI runs the same. Run it before saying work is done, and
  report failures with their output. **Read a check's exit code, not only its trimmed output** (sprint 5.4
  retro; conventions): `pnpm lint | tail` exits with `tail`'s 0.
- **`pnpm ci:local` before a CI run on GitHub** (maintainer, 2026-12-04, sprint 1.4): it runs CI's steps (`pnpm check
  && pnpm e2e`), and the end-to-end test uses CI's kind of scrollbars, so a local pass means CI should pass. Not before
  `pnpm ci:report`, which runs the same itself (maintainer, 2026-12-12, T5-27): T5-27's close ran the whole e2e suite
  twice in ten minutes, once as the warning run and once as the gate. **The gate
  for a sprint or task PR is `pnpm ci:report`** (maintainer, 2026-12-09, T4-8): on the PR's pushed head, with a clean
  tree and one run at a time, it runs `pnpm check` then `pnpm e2e` in a throwaway clone (its own install, a scrubbed
  environment, `.nvmrc`'s Node) and `pnpm check` in a new Ubuntu 24.04 container (Docker, on this Mac's own CPU: arm64
  natively on Apple silicon since sprint 4.4, `--linux-platform amd64` for GitHub's), and posts each exit code to that
  commit as the `ci:local (macOS)` and `ci:local (Linux)` statuses, each naming the tree it checked. **Each test runs
  once where it counts** (maintainer, 2026-12-13, sprint 4.4): the full e2e suite runs in the gate and in the release's
  tag run, and nowhere else. GitHub's runners don't run for a PR from a branch of this repo. CI's Ubuntu job runs on a
  contributor's PR (from a fork) when it is opened ready or marked ready, on demand, and on a push to `main`, where it
  stops at once when a `ci:local (Linux)` success on a commit the push brought in names the pushed tree: a direct push
  the gate never saw still runs `pnpm check`. Its macOS job runs only on a contributor's PR labelled `macos-e2e`; its
  nightly and on-demand e2e runs went in sprint 4.4. **No push to a PR runs CI** (maintainer, 2026-12-05). A sprint or
  task PR stays a draft until its close is committed (sprint 1.5 retro), and the gate runs once, before the close
  (maintainer, 2026-12-12, T5-27): `pnpm check`, then the work pushed to the draft PR, `pnpm ci:report` on that head,
  and only once it passes the close (the 🟢 row, the sprint file: Markdown) committed and pushed, `pnpm ci:report` run
  on it once more, and the PR marked ready. **A Markdown-only change skips the full run on its own** (maintainer,
  2026-12-05, sprint 2.2 close; automatic since sprint 4.4): when only `*.md` outside `src/`, `e2e/`, `tools/` and
  `scripts/` changed since the last tree both statuses passed on (or since `origin/main` for a train, or a branch never
  gated), `pnpm ci:report` runs `pnpm check` alone on the Mac, about a minute, and posts both statuses, saying so;
  `--full` runs everything. So a push after the green run, the close included, gets `pnpm ci:report` again, and the
  merge's push to `main` finds its tree. (`pnpm ci` is pnpm's own clean install, not this.) **In a lead's batch the gate is
  the train's** (sprint 5.18): `pnpm ci:report --train` once on the train's commit; a worker runs only its changed
  files' checks and its boundary's e2e specs (`docs/workflow.md` → *batch*). A branch outside a batch keeps its own
  gate.
- Tests: Vitest, next to the code (`*.test.ts`). `pnpm e2e` drives the built window with Playwright and a fake `claude`
  (`e2e/`), in the gate and the release's tag run. **No retries** (maintainer, 2026-12-13, sprint 4.4):
  `playwright.config.ts` keeps `retries: 0`, and a test that fails while the code is right is a flake, not bad luck: it
  gets a row and a fix (a wait for the state that lasts, or the race made certain), and the fix's test is run with the
  fix out, as below. A pass on a retry would hide it, as T4-29's race hid on the Mac. **Each test has a budget**
  (maintainer, 2026-12-13, sprint 4.4): 8 s for an e2e test, 1 s for a unit test. `pnpm e2e` writes every test's time,
  slowest first, and Canopy's launches per spec to `test-results/e2e-timings.txt`; `pnpm test:timings` lists the unit
  tests over theirs. A test over budget is made faster, or its sprint says why it needs the time. The suite runs 4
  workers here and 2 on GitHub's runners; a spec keeps its temporary folders, data folders and sockets its own. A fixed
  wait in a spec is a window that must pass or a race-maker, and says which; anything else waits for the state, and
  a spec that waits out main's 10 s reads shortens them (`SHORT_READS` in `e2e/app.ts`). **A new key Canopy depends on is pressed
  for real once, and its e2e test sends it through main** (maintainer, 2026-12-17, T4-52): Playwright's key skips macOS
  and main's `before-input-event`, so T7-28's ⌘Esc passed its tests for a sprint while a real one never reached Canopy.
  The test sends the key with `webContents.sendInputEvent`, and the batch's walk presses it on a real keyboard.
  **An e2e test of a hover or key-held effect asserts the effect itself in the DOM**
  (maintainer, 2026-12-07, sprint 2.9 retro), not only that the click works: 2.9's first link test passed while the ⌘
  underline never showed, which only the screenshot look caught. **A test of a fix is run once with the fix taken out,
  and must fail** (maintainer, 2026-12-09, sprint 2.12 retro): 2.12's first e2e test of the artifact watch passed
  without the fix, as the fake's order never met the race the fix is for.
- **A value that crosses from main to the window and back gets a test that crosses it too** (maintainer, 2026-12-12,
  sprint 5.18 retro): an e2e test, or a unit test of the request the window sends, not each side alone. 5.18's
  join read the plan item from the window's start request, which a start from a session's ask never carries, so no
  branch ever joined the lead's batch; every unit test passed, and only the first e2e run found it.
- **One spec file is `pnpm e2e e2e/<name>.spec.ts`, with no `--`** (maintainer, 2026-12-11, T5-23): Playwright drops a
  filter that follows `--` and runs every test, so T5-23's three single-spec reruns ran the full suite, about 4 min
  each. `--list` shows it: with the `--`, every spec file; without it, the one named.
- **A change to what a light or state means finds the tests it breaks with a full `pnpm e2e` run** (maintainer,
  2026-12-09, sprint 2.14 retro), before naming another sprint's files in *Parallel work*: a grep for the old value
  finds waits before a turn as well as after. 2.14 named T2-22's and 5.6's spec files from a grep for `idle`; the run
  showed they waited for it only before a turn, and needed nothing.
- **Changing the state rule** (`src/main/agents/claude/state.ts`) means re-running `pnpm e1 analyze` on a saved E1 run
  and checking the verdict didn't change (maintainer, 2026-12-04, sprint 1.2 retro).
- **After a Claude Code upgrade**, run `pnpm e1 run --rounds 2 --sessions 2`, `pnpm e1 merge` and `pnpm e1 checks`
  (sprint 2.7): together they re-measure every signal Canopy depends on, in about two minutes of short Haiku turns. A
  FAIL means a signal changed; read the run's report before changing the adapter. Add `--live-artifacts` to re-measure
  an artifact's watch (maintainer, 2026-12-09, sprint 2.12 retro): it publishes a private probe, *Canopy e1 probe*, on
  the signed-in account, to delete after.
- **After a `gh` or `glab` upgrade, run `pnpm e1 checks --only issues,gh-telemetry`** (maintainer, 2026-12-13, T5-66):
  it re-measures that the CLI reads a repo's issues as Canopy reads them and calls nothing of its own.
- `pnpm dev` runs the app with hot reload. The window is sandboxed (ADR 0007): anything it needs from the machine is
  added to `CanopyApi` in `src/shared/api.ts` and validated in main.
- `pnpm dist` packages the app for this machine into `dist/` (ADR 0016); `pnpm e2e:packaged` runs the end-to-end
  tests against that build. **A release is the tag's run alone** (maintainer, 2026-12-13, sprint 4.4): a pushed
  `v<version>` tag runs `.github/workflows/release.yml`, which checks, builds for Apple silicon and Intel
  (Linux left the release on 2026-12-18, T4-85), drives each with `pnpm e2e:packaged` and makes a draft release; there is no dry run before it, and no CI e2e
  run either. When the tag's run fails, no draft is made: fix it on `main`, then `git tag -f v<version>` on the fix
  and `git push -f origin v<version>`, which runs it again. A PR that changes packaging runs `pnpm dist` and
  `pnpm e2e:packaged` here, which covers the Apple silicon build. An
  unpackaged run keeps its data in `canopy-dev`, a packaged one in `Canopy`. **A release build is checked as a
  stranger gets it** (maintainer, 2026-12-06, sprint 4.1 retro): downloaded in a browser, so it carries the quarantine
  flag, and opened from the Finder. `gh run download` sets no flag, and the e2e tests start the binary directly, so
  neither meets Gatekeeper: 4.1's unsigned dry-run build passed both, and a browser download of it was "damaged".

## Working together

- **Propose, then act; small choices through `AskUserQuestion`**, recommended option first (conventions, *Rules
  every skill keeps*). A worker in a lead's batch has its go-ahead from the batch's start (sprint 5.18); it still asks
  when its task outgrows its row.
- **Spikes and trials follow `/canopy:sprint-start`, step 6** (sprint 5.28): read the reference first, trial the
  smallest version in the exact form shipped, never write what every session reads, and offer three or four variants
  of a look, as a static page with a switcher published as a private artifact (maintainer, 2026-12-17). This repo's
  own: **when the repo's Playwright wants a Chromium that isn't cached, the spike points `executablePath` at a cached
  one** rather than downloading (sprint 2.8 retro); **a Playwright script that looks at the built app runs from
  `.look/` in the checkout** (gitignored; sprint 2.10 retro), and is deleted after, as Node finds `@playwright/test`
  and `e2e/app.ts` only from inside the repo. **Before a new trial, read the saved runs**: a `pnpm e1 checks` run
  keeps every scenario's hooks, registry reads and status lines (sprint 2.8 retro). **A trial lists `~/.claude.json`'s
  keys before and after** (sprint 2.13 retro: `select_browser` saved its choice there). **A trial posts only to an
  inbox it started** (sprint 5.6 retro): named by the path its own session reported, never picked by listing
  `/tmp/cc-socks/`, where the maintainer's own sessions listen. **A value passed as a CLI's positional argument is
  trialled behind a flag of several values and as a word that names one of the CLI's own commands** (maintainer,
  2026-12-12, sprint 5.21 retro): `claude -- doctor` still ran `claude doctor`.
- **Driving the app, stub native dialogs first** (maintainer, 2026-12-04, sprint 1.1 retro): when Claude clicks
  through Canopy's window, it checks that each native dialog (folder picker, message boxes) is stubbed before the
  click — an unstubbed one opens on the maintainer's screen.
- **A new way into an existing view opens it the way the view's own button does** (maintainer, 2026-12-10, sprint
  5.11 retro): a link or a menu calls the same steps, mount included, not only the flag that shows it. 5.11's `show`
  link to *Plans* set `plansOpen` and did nothing until *Plans* had been opened once by its button; the e2e run
  caught it.
- **A manual check is prepared, walked, then verified** as `/canopy:sprint-close`, step 5 says (maintainer,
  2026-12-11 to 2026-12-16; generic since sprint 5.28): settings and prompts named at their step, a walk page with
  *Pass*, *Fail* and *Skip* when the session has the artifacts tools (shared as *Editor*), no close timing, a step that
  changes later ones last, and each result read from what it left behind. **It is a watched walk** (maintainer,
  2026-12-18, sprint 4.5): the user only does the steps, and Claude launches the check Canopy shown with
  `pnpm walk launch`, reads it and never drives it, follows `pnpm walk watch`, marks each step on the page from its
  evidence, leaves the user to mark only looks, and stops the walk at the first failure (`docs/workflow.md` →
  *sprint-close*). This repo's own: **its throwaway repo is under `canopy-e1/`**, with its plan and files, run in a
  build or the `pnpm dev` command, and **the walk's repos
  differ from their first letter** (T4-47: *b30* beside *b30s*). **The settings it names are Canopy's** (a repo's
  plan, *Workflow plugin*, *Issues*, setup script, found worktrees; app settings) and Claude Code's (T5-40). **The walk
  page is made from the template in `tools/walk/page/`** with the walk's own `steps.json` (sprint 4.5; from the last
  walk's page before it, T4-27). **Its steps name what the
  window shows** (the full sidebar's own buttons, *Stop* and *Reopen*; a step that wants a *turn ended* card selects
  another session first) **and sessions as Canopy numbers them, per repo** (T4-40: each repo's first is *Session 1*).
  **A step that has a session run something is trialled in a real session first** (T4-42: Claude refused a bare
  `sleep 60`), unless it is carried over unchanged from a walk that passed (sprint 4.5). A close-timing step is run by Claude in the hidden built app. Each step is checked against the repos'
  git state, Canopy's session API, its `messages.json` log and **every session's transcript** (T4-21): the ids are in
  the data folder's `sessions.json`, each transcript is `~/.claude/projects/<its folder, each / and . as
  ->/<id>.jsonl`, and `pnpm transcript <data folder>` prints them (T5-74; `--session`, `--last <n>`, `--full`).
  Read-only, and never quoted into a commit: transcripts carry local paths and private text. (Canopy itself still reads
  only what an ADR names; this is Claude checking it.) **In a batch, the manual checks are one row and wait until the
  whole batch is on `main`** (`/canopy:batch`, step 1), run in one build of it before the next batch starts if that
  batch builds on what they check. A failure becomes a task.
- **Look at a UI change in the built app before handing it over** (maintainer, 2026-12-04, sprint 1.4 retro): drive
  it with the e2e fake `claude` and stubbed dialogs, take screenshots and check them, then ask the maintainer to test.
  **Switch to another session and back while looking** (maintainer, 2026-12-05, sprint 2.2 retro): that is how 2.2's
  open diff was found to be lost on a switch. **Launch it with `CANOPY_HIDE_WINDOW=1`** (maintainer, 2026-12-05,
  T2-6), as `pnpm e2e` does: a shown window takes the maintainer's screen and keyboard, and keys typed meanwhile reach
  it. Screenshots of the hidden window work. **A watched walk's window is the one launch that is shown** (sprint 4.5):
  `pnpm walk launch`, for the maintainer to drive, on a data folder under the system's temporary folder. **And
  without `ELECTRON_RENDERER_URL`** (maintainer, 2026-12-06, sprint 2.6 retro): Claude's sessions run inside the
  maintainer's `pnpm dev` Canopy, whose dev-server URL is in their environment, and a Canopy launched with it loads
  the running Canopy's page instead of the build. `pnpm e2e` drops it; a launch by hand runs under
  `env -u ELECTRON_RENDERER_URL`.
- **Never touch the maintainer's own Canopy** (maintainer, 2026-12-06, sprint 2.5): they run it day to day with
  `pnpm dev` from the main checkout. Claude never runs `pnpm dev`, and launches Canopy only with
  `CANOPY_USER_DATA_DIR` set to a temporary folder, as `pnpm e2e` does: every instance otherwise shares the app data
  folder, and a second one overwrites the first's `repos.json`, `sessions.json`, `settings.json` and `usage.json`.
  It leaves out `ELECTRON_RENDERER_URL` too, as above. In the main checkout, Claude pulls or switches branches only
  after asking, since its files are what the running Canopy serves.
- **Test against the real external tool, not a mock** (same retro): the real `nc` on CI's Linux runner caught a
  forwarder that hung on every event; a mock would have passed. Keep tests that run the actual command.
- **A new signal gets a one-session trial before it drives a light** (maintainer, 2026-12-04, sprint 1.2 retro).
  Both lights the maintainer found wrong in 1.2 (a background shell; Esc on a question) were cases E1 never tried; a
  one-prompt trial settled each in minutes. **The trial also runs the in-session commands that change a session** —
  `/resume`, `/clear`, `/compact` (maintainer, 2026-12-05, sprint 2.1 retro): E1 never tried them, and a light that
  froze after `/resume` went unseen from 1.2 to 2.1. **Once a sprint depends on what a trial measured, it adds a
  check to `pnpm e1 checks`** in that same sprint (maintainer, 2026-12-06, sprint 2.7 retro), so the regression run
  after an upgrade keeps up: 2.7 had to catch up on six sprints' trials, and found the status line had changed.
  **A check of a race asserts that the race happened** (maintainer, 2026-12-07, sprint 1.6 retro): a WARN when the
  run went the other way, and its fixture cut from a run that hit it. 1.6's `esc-early` first passed without testing
  the order T1-6 is about.
- **The e2e fake `claude` replays sequences measured from the real one** (same retro), cited in its comments — never
  invented ones. **It replays them in the measured order** (maintainer, 2026-12-08, sprint 5.2 retro): 5.2's fake
  cited the registry entry coming after the input box and wrote it before, so a prompt typed on it sometimes landed
  ahead of `> `.
- **A change to how keys reach a session gets a check with the real `claude`** (maintainer, 2026-12-06, sprint 2.4
  retro), in the hidden window: type, read the screen, never submit (no tokens). The fake `claude` can't show the
  terminal's own echo; that check found early keys echoed over Claude's first screen, and a quit racing a reopen.
  **A parent folder's trust doesn't reach a repo inside it** (maintainer, 2026-12-08, sprint 5.2 retro): a check in a
  new repo meets the folder-trust prompt, and accepting it writes that folder into `~/.claude.json`. Keep such a repo
  in one stable folder under the e1 harness's `canopy-e1/`, so a rerun adds nothing; trusting a repo covers its
  worktrees.
- **A sprint that changes a workflow skill runs its manual checks on the branch's copy** (maintainer, 2026-12-09,
  sprint 5.5 retro; sprint 5.16; T5-26, 2026-12-12): a session Canopy starts runs the skills of the Canopy that
  started it, never the branch's (`src/main/workflow-plugin.ts`). A packaged Canopy passes the `plugin/` in its
  build's resources, so its sessions run that build's skills until it is rebuilt and installed again; `pnpm dev`
  passes the `plugin/` of the checkout it runs from, the main checkout, so its sessions run `main`'s skills once that
  checkout is pulled. Check in a session started with `claude --plugin-dir <worktree>/plugin`, in the form shipped.
  5.5's `/task start` was checked in a throwaway repo carrying the branch's commands. **In a batch, only the checks
  that need the sprint open and the branch's skills run before the merge**; one that needs the built app goes in the
  batch's manual-check row (`docs/workflow.md` → *batch*, T5-49).
- When the maintainer corrects a repeated kind of mistake, propose a fix to this file, `docs/workflow.md` or a
  skill rather than just noting it.

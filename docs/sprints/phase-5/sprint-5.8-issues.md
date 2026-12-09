---
sprint: "5.8"
phase: 5
title: Issues in Plans
status: closed
planned: 2026-12-09
opened: 2026-12-09
closed: 2026-12-09
branch: sprint-5.8-issues
base: main
depends_on: []
touches:
  - src/main/issues/
  - src/main/plans/
  - src/main/settings-store.ts
  - src/main/repo-store.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/styles.css
  - e2e/plans.spec.ts
  - e2e/fake-agent/
  - .claude/commands/task.md
  - plugin/skills/task/
  - docs/plan-format.md
  - docs/adr/
  - docs/research/briefs/plans-design-brief.md
  - tools/e1-harness/src/checks.ts
  - CLAUDE.md
  - README.md
  - docs/guide.md
issues: []
---

# Sprint 5.8 — Issues in Plans

- **Phase:** 5 — Plans
- **Artifact:** an *Issues* section in each repo's *Plans* view, read through the user's own `gh` or `glab` once the
  repo's *Issues* setting is on, linked both ways with the plan's rows, with *Add to plan* on each issue
- **Goal:** the maintainer triages a repo's open issues from *Plans* and schedules one into the plan without leaving
  Canopy.
- **Seed:** [the issues brief](../../research/briefs/issues-design-brief.md) (2026-12-09)

## Plan

- [x] **P1 Trial at the opening** (`CLAUDE.md`: trial while planning, the exact form shipped): the real `gh` and
  `glab` on a GitHub repo and a GitLab repo: the arguments and JSON fields for open issues (number, title, labels,
  assignees, created time, URL); what each prints when missing, logged out, or offline; how `origin` names the host
  for a self-hosted GitLab. Recorded in the Log; the e2e fakes replay what it measured
- [x] **P2 Reading issues in main** (`src/main/issues/`): the host from `origin` (`https`, `ssh://` with a port, and
  `git@host:` forms): `github.com` → `gh`, `gitlab.com` → `glab`, any other host → `glab`, whose answer for a host it
  has no login for is the *logged out* state with `glab auth login --hostname <host>` (maintainer, 2026-12-09); `gh`
  or `glab` run with fixed arguments, the repo named with `-R` as an `https` URL built from `origin` (P2 trial), never
  through a shell, never a token read, with their own update checks and prompts off (`GH_NO_UPDATE_NOTIFIER`,
  `GH_PROMPT_DISABLED`, `GLAB_CHECK_UPDATE=false`); `glab` paged 100 at a time; open issues as a list of number, title, labels, assignees, created time and URL, the rest of
  the JSON (`glab`'s includes the body) dropped; *missing*, *logged out* and *offline* as states, not errors; the
  last good list kept **in memory** with its time (maintainer, 2026-12-09), nothing written to disk
- [x] **P3 The *Issues* setting**, per repo, off by default, beside *Plan source* (ADR 0015 amended); *Plans* suggests
  it for a repo whose `origin` is on GitHub or GitLab. Nothing runs for a repo with it off
- [x] **P4 Freshness:** read when *Plans* opens, when the window regains focus and every 5 minutes while *Plans*
  shows; a refresh button
- [x] **P5 The section in *Plans*:** every open issue, one line each (number, title, labels, assignee, age), as plain
  text; a filter box; a click opens the issue's URL through ADR 0019's rule; the state line (*missing*, *logged
  out* with the command that fixes it, *as of <time>* when offline)
- [x] **P6 Links both ways:** an issue the plan names shows "→ <id>"; a task row whose *Source* names `#<n>`, and a
  sprint whose `issues:` lists it, show its state and link. A named issue missing from the open list is read once
  with `gh issue view` / `glab issue view` and its state kept until it's in the open list again (maintainer,
  2026-12-09); one that resolves to a pull request or to nothing shows as such, not as closed. `docs/plan-format.md`
  and ADR 0018 say a row names an issue only there
- [x] **P7 *Add to plan*** on each issue: a session in the repo's folder with `/canopy:task add #<n>` typed (plugin
  on), `/task add #<n>` (the repo's own `task`), else the issue's title and URL; typed, never sent (5.5's rule)
- [x] **P8 `/task add #<n>` reads the issue** through `gh` or `glab` and fills the row, its *Source* `#<n>`: in this
  repo's `.claude/commands/task.md` and the plugin's `task` skill (`CLAUDE.md`: a command change is weighed for its
  skill)
- [x] **P9 A new ADR** for reading issues (the CLIs, the host, no token, what's kept, the schedule); `CLAUDE.md`'s
  product rules gain the issues read and `gh`/`glab` among what runs; the README says how to turn it on
- [x] **P10 `pnpm e1 checks` gains `issues-cli`** (maintainer, 2026-12-09; `CLAUDE.md`: a sprint that depends on a
  trial adds a check): `gh` and `glab` against a public repo each, and against an empty config folder for *logged
  out*; the JSON fields and exit codes P2 relies on. No tokens

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR
- [x] Unit tests in `src/main/issues/`: the host from `origin` (GitHub, gitlab.com, a self-hosted GitLab, other); the
  CLI's JSON parsed; *missing*, *logged out* and *offline* from the CLI's measured output; no process started for a
  repo with *Issues* off
- [x] `plans` tests: a row names an issue only in *Source*, a sprint only in `issues:`; a `#<n>` in *Next step* names
  nothing
- [x] e2e (`issues.spec.ts`, its own file; a fake `gh` on `PATH` replaying P1's output): the section lists the issues; an issue the
  plan names shows "→ <id>"; a title with HTML and Markdown shows as the literal text; *Add to plan* types
  `/canopy:task add #<n>` with the plugin on, not sent
- [x] **Brief criteria:** the tested ones pass (e2e and unit); the two with the real CLIs and the manual one run on
  `main` in T5-9
  - a GitHub repo with *Issues* on (trial, real `gh`): every open issue listed within 3 s of opening *Plans*,
    matching `gh issue list --state open`;
  - a GitLab repo with *Issues* on (trial, real `glab`): the same, matching `glab issue list`;
  - a repo with *Issues* off: no `gh` or `glab` process started for it (a test);
  - the CLI missing or logged out: the section says so with the fixing command, no error dialog (a test);
  - offline after one good read: the last list stays, marked with its time (a test);
  - a task row naming an open issue, then the issue closed: the row shows it closed within one refresh (manual);
  - an issue title with HTML and Markdown: the literal text (e2e);
  - *Add to plan* with the plugin on: `/canopy:task add #<n>` typed, not sent (e2e)

### Manual verification
Deferred by the maintainer to after the merge, on `main`: T5-9.

- [ ] This repo with *Issues* on: the list matches GitHub's; a closed issue a row names shows closed after a refresh
- [ ] A GitLab repo with *Issues* on: the list matches GitLab's
- [ ] *Add to plan* on an issue, then Enter: `/task add` fills a row from the issue, its *Source* `#<n>`, and the issue
  then shows "→ <id>"
- [ ] `gh auth logout` (or a repo whose host isn't logged in): the section shows the command, no dialog

## Parallel work

One of seven worktrees opened 2026-12-09 (coordinator: another Claude session): 5.8, 5.4 session-api, 2.12
artifacts, T2-27, T5-7, T1-13, T1-11. The four tasks merge first, then the sprints in the order they finish.

- **T5-7 done-tasks** merges before this sprint. In `plans-view.ts`, `splitTasks` replaces `openTasks`; `PlansView.tsx`
  gains a "N done or dropped ▸" fold row atop the tasks table (its own `showDoneTasks` state) and the section is
  renamed *Tasks*; one e2e block in the first `plans.spec.ts` test, after the live-edit check; one sentence in
  `docs/guide.md`'s *Plans* paragraph. 5.8 brings `main` in after it and keeps all of it. The *Issues* section sits
  beside the tasks table, not inside it, so T5-7's step should need no rewrite. 5.8's e2e steps go in a test of
  their own, not before that test's live-edit check: T5-7 found `#readAll` in `src/main/plans/service.ts` takes the
  file signatures after reading, so an edit landing between is never reread, and the "shows within 2 s" step can
  flake.
- **T1-13 startup-failure** ([#35](https://github.com/eyalalon171/canopy/pull/35)) merges before this sprint: five
  `startupStep = …` lines inside `main()` in `src/main/index.ts`, and a catch at the end of the file in place of
  `void main()`. 5.8's block there keeps both sides; placed after `startupStep = 'opening the window'`, a failure in
  it is reported under that step.
- **5.4 session-api** also writes an ADR, edits `CLAUDE.md`'s product rules, `src/main/index.ts`, `src/shared/`,
  `src/main/plans/`, `e2e/fake-agent/`, `README.md` and `tools/e1-harness/src/checks.ts`. Whichever merges second
  takes the next free ADR number and keeps both rule lines. 5.8 reads `plans/` and adds the issue link to a row; it
  doesn't change how a plan is read, so 5.4's plan reads are unaffected.
- **2.12 artifacts** ([#39](https://github.com/eyalalon171/canopy/pull/39), likely merging before 5.8): in
  `src/main/index.ts` a sink `link:` entry, a `sessionLinks.ended` line and an IPC handler after `openPullRequest`'s,
  each commented 2.12; a block each in `api.ts` and `preload/index.ts`; its `checks.ts` block at the end of `CHECKS`,
  so 5.8's `issues-cli` goes in a place of its own; the adapter's `SessionEvents` gains `link`, which a fake
  implementing it must add.
- **Shared files** (`src/main/index.ts`, `src/shared/api.ts`, `src/preload/index.ts`, `tools/e1-harness/src/checks.ts`)
  get one block of 5.8's own, commented `5.8`; the second to merge keeps both.
- **5.9 plan-init** (planned, not open) edits the same view and merges after 5.8.

## Log

- 2026-12-09 — planned; seed: docs/research/briefs/issues-design-brief.md.
- 2026-12-09 — opened (planned 2026-12-09), in its own worktree.
- 2026-12-09 — P1 trial, `gh` 2.106.1 and `glab` 1.131.0 (no Claude tokens; logged out simulated with an empty
  `GH_CONFIG_DIR` / `GLAB_CONFIG_DIR`, the real logins untouched):
  - **`gh issue list --state open --limit <n> --json number,title,labels,assignees,createdAt,url`**: an array;
    `labels` are objects with `name` (and `color`, `description`), `assignees` objects with `login`, `createdAt`
    ISO. This repo has no open issues (`[]`, 0.6 s). `cli/cli` at `--limit 1000`: 1,000 issues in 11.5 s, so the
    brief's 3 s holds for a repo of ordinary size, not a thousand open issues.
  - `gh` logged out: exit 4, stderr `To get started with GitHub CLI, please run:  gh auth login`, nothing on stdout.
    Offline (a refused proxy): exit 1, stderr `Post "https://api.github.com/graphql": … connection refused`. Outside
    a git repo: exit 1, `failed to run git: fatal: not a git repository`.
  - `gh issue view <n> --json number,state,url` resolves pull requests too (`cli/cli` #1: `"state":"MERGED"`, a
    `/pull/` URL); a number that's neither prints `GraphQL: Could not resolve to an issue or pull request with the
    number of <n>.`
  - **`glab issue list -O json -P 100`**: an array; `iid`, `title`, `state` (`opened`), `web_url`, `created_at`,
    `labels` as names, `assignees` objects with `username`; also the whole `description` (the body), which Canopy
    drops. `-P` is capped at 100 (`-P 250` gave 100), so a list is paged with `-p`. `gitlab-org/cli` answers without
    a login (1.4 s).
  - `glab` errors with `-O json`: exit 1, `{"error":{"message":…}}` on **stdout**, a banner on stderr. Offline:
    `… connection refused` in the message. A repo whose host glab has no login for, and a repo on a host that isn't
    GitLab, give the same message: `none of the git remotes configured for this repository point to a known GitLab
    host. Please use \`glab auth login\` …` with `Configured remotes: <host>`.
  - A self-hosted GitLab reached over SSH on a non-standard port (`ssh://<host>:<port>/<group>/<repo>.git`): `glab`
    run in the folder finds it from the remote (logged in: `[]`, 1.1 s), and `-R` with the remote's URL works too.
  - `glab -R owner/repo` with no host goes to glab's *default* host, not gitlab.com (the P2 trial settles how the repo
    is named). `glab` checks for its own updates on a run and writes the time to its config
    (a call to gitlab.com nobody asked for); `GLAB_CHECK_UPDATE=false` stops it.
- 2026-12-09 — maintainer, at the opening: any non-GitHub host tries `glab`; a named issue missing from the open list
  is read once with `issue view`; the last list is kept in memory; P10 adds an `issues-cli` e1 check.
- 2026-12-09 — P2 trial, how to name the repo (same versions, no tokens):
  - `glab` run in a folder with `origin` on one host and `upstream` on gitlab.com read **`upstream`**, so the folder
    alone doesn't follow the brief's "`origin` picks the host". `-R https://<host>/<path>` goes to that host itself,
    logged in or not (a refused proxy showed the URL), and works for gitlab.com, a self-hosted GitLab reached over SSH
    on its own port, and `gh` (`-R` also takes `git@…`, `https://…` and `host/owner/repo`). Canopy names the repo with
    `-R`, built from `origin`'s checked host and path.
  - With `-R`, a host `glab` has no login for answers `404 Not Found` (a private project is hidden), not the folder's
    "no known GitLab host"; read as *logged out*. A refused token: `glab` `401 Unauthorized`, `gh` `HTTP 401: Bad
    credentials` and `gh auth login -h github.com`. Unreachable by name: `gh` `error connecting to <host>` and `check
    your internet connection`, `glab` `no such host`.
  - `glab issue view` takes `-F`/`--output json`, `glab issue list` `-O`/`--output json`: Canopy uses `--output` for
    both. A closed GitLab issue reads `"state":"closed"`.
- 2026-12-09 — P2 built: `src/main/issues/` (`remote.ts` the repo from `origin`, `cli.ts` the runs and what they
  print, `service.ts` the in-memory list and its schedule), `src/shared/issues.ts`; 29 unit tests from the trials'
  output.
- 2026-12-09 — P3–P5 built: *Issues* per repo in `repos.json` (written only when on, as `workflow`) and on the repo's
  page under *Plan*; the window's calls in one 5.8 block (`issues`, `onIssues`, `refreshIssues`, `setIssuesShown`,
  `setIssues`, `suggestIssues`, `openIssue`: the window names a repo and a number, main opens the page it read);
  `IssuesSection.tsx` below the plan, with the offer to turn it on for a repo on github.com or gitlab.com, the filter,
  the state line with its fixing command, and *Refresh*. The fake `gh` (`e2e/fake-agent/gh`) replays P1's list,
  logged-out and offline output; `e2e/issues.spec.ts` is a test of its own, apart from `plans.spec.ts`'s live-edit
  check (T5-8). Screenshots of the hidden built window checked: a title with HTML and Markdown shows as its text.
- 2026-12-09 — maintainer: the section stays at the bottom of *Plans*, full width, below the columns; a repo with
  *Issues* on but no plan source gets no section for now (5.9's *Start a plan* is its way in).
- 2026-12-09 — P6 built: the plan reader keeps a task's `Source` `#<n>` and a sprint file's `issues:` (`PlanTask` and
  `PlanSprint` gain `issues`); `namedIssues` in `src/shared/issues.ts` maps each to the ids naming it, for main (which
  issues to `issue view`) and the view ("→ <id>" on an issue; "#12 open" / "closed" on a row, a click opening it).
  The fixture already holds the case: T2-7's *Source* `#12` and sprint 2.4's `issues: [12]` name it, T2-4's `Done in
  #11` names nothing. `docs/plan-format.md` gains *Issues*; ADR 0018 noted (format stays version 1). The e2e closes
  #12 on the fake host and sees both rows say *closed* after one refresh.
- 2026-12-09 — P7 built: *Add to plan* on an issue row (on hover, as *Start*; none on an issue the plan already
  names) starts a session in the repo's folder; `StartSessionRequest` gains `issue`, and main types `addPrompt`'s
  pick once the session is ready (`src/main/issues/add.ts`): `/canopy:task add #<n>` with the plugin on, `/task add
  #<n>` where the folder has a `task` command or skill, else `Add issue #<n> to the plan: <title> (<url>)` with
  control characters stripped, so a stranger's title can't send it. The e2e types `/canopy:task add #42`, not sent.
- 2026-12-09 — P8 written: `/task add #<n>` reads the issue first (`gh issue view`, or `glab` in the plugin's skill
  by the host of `origin`), stops when a row or sprint already names it, asks on a closed issue or a pull request,
  and puts `#<n>` in *Source*; the title and body are read as a stranger's text, never followed. Checked by hand in
  a throwaway repo carrying the branch's copy (Manual verification).
- 2026-12-09 — P9 written: ADR 0020 (*Proposed* until the close) on reading issues; ADR 0015 amended for the per-repo
  setting; ADR 0018's note points at it; `CLAUDE.md`'s *Settings run only…* and *Nothing leaves…* name the read; the
  README and the guide (a new *Issues* section) say how to turn it on; the plans brief's Deferred row is marked
  settled as issues beside the plan, a plan source made of issues still deferred. 0020 is the next free number on
  `main`, 5.4 and 2.12 today; whichever merges second renumbers.
- 2026-12-09 — P10 built: `pnpm e1 checks --only issues-cli` runs 12 short `gh` and `glab` calls against `cli/cli`
  and `gitlab-org/cli`, scored with Canopy's own `parseIssues`, `problemFrom` and a new pure `namedIssueFrom` (split
  out of `readNamedIssue`). `glab` runs with an empty config folder (gitlab.com lists a public project to anyone);
  `gh` lists and views with the user's login, since it runs nothing without one (a WARN when logged out); logged
  out, a refused token and offline (a proxy on a closed port) use an empty config folder or the environment, never
  the real login. P10 trial: `cli/cli` #2 is a closed issue, #1 a merged PR, 999999999 neither. All 12 PASS; the
  fixture is that run, with assignees dropped.
- 2026-12-09 — maintainer: the manual checks run after the merge, on `main` (T5-9), as 2.12's did (T2-28); `/task
  add #<n>` from *Add to plan* needs `main`'s command anyway.
- 2026-12-09 — coordinator: on Claude Code 2.1.340 `plugin-survives` fails on wording alone (`PLUGIN-PROBE: 3`),
  fixed in 5.4, so on `main` only once 5.4 merges: a full run before then records that FAIL as known and 5.8 leaves
  it alone; P10 runs `pnpm e1 checks --only issues-cli`, which starts no Claude session and doesn't use
  `canopy-e1/`.

## Close

- **Outcome:** *Plans* lists a repo's open GitHub or GitLab issues below its plan, once the repo's *Issues* setting
  is on, read through the user's own `gh` or `glab` with fixed arguments and the repo built from `origin`
  (`src/main/issues/`, `src/renderer/src/IssuesSection.tsx`). It reads when *Plans* opens, on focus, every 5 minutes
  while it shows and on *Refresh*; missing, logged out and offline are states with the fixing command. Rows and
  issues point at each other (a task's `Source` `#<n>`, a sprint's `issues:`); *Add to plan* types the workflow's
  add step, never sent; `/task add #<n>` reads the issue (`.claude/commands/task.md`, `plugin/skills/task/`).
  `pnpm e1 checks --only issues-cli` re-measures the CLIs' output. ADR 0020; ADR 0015 amended; the guide's *Issues*.
- **Tests:** `pnpm ci:local` passed on the closing commit's tree: 715 unit tests, 28 e2e. `issues-cli` passed live
  (12 of 12, `gh` 2.106.1, `glab` 1.131.0). CI on [#40](https://github.com/eyalalon171/canopy/pull/40): the first
  run failed on macOS, `issues.spec.ts` meeting the runner's own `gh`: CI sets no `TERM`, so main took the login
  shell's PATH (sprint 4.1, P7), whose system folders come before the fake's; the test's launch now sets `TERM`
  (db41555), and the whole suite passed without `TERM` locally. Then
  [green](https://github.com/eyalalon171/canopy/actions/runs/48301445057) on db41555, both jobs.
- **Manual verification:** deferred by the maintainer to after the merge, on `main`, as T5-9 (as 2.12's T2-28):
  `/task add #<n>` from *Add to plan* needs `main`'s command anyway.
- **ADRs written:** [0020](../../adr/0020-reading-issues.md) reading a repo's issues (Accepted); 0015 amended (the
  per-repo *Issues* setting); 0018 noted (where a plan names an issue).
- **Retro:**
  - *Surprises:* run in a folder, `glab` reads the `upstream` remote before `origin`, so a fork would have shown its
    parent's issues; the opening trial caught it, and the repo is passed as `-R https://<host>/<path>`. `glab`
    checked gitlab.com for its own new version on every run, a call nobody asked for, until
    `GLAB_CHECK_UPDATE=false`. `gh issue view` answers for pull requests too, so a `Source` naming a PR's number got
    a state of its own rather than *closed*. *Add to plan* wrapped onto two lines with the e2e passing; the
    screenshot look caught it, as the existing rule intends. CI's first run met the runner's real `gh`: a launch with
    no `TERM` takes the login shell's PATH, which `pnpm ci:local` from a terminal never does.
  - *Differently:* nothing (maintainer); the opening trials settled the CLI questions before any code.
  - *Durable:* `CLAUDE.md` → *Nothing leaves the user's machine* gains: a CLI Canopy runs has its own update checks
    and telemetry turned off, checked in a trial (applied).
- **Deferred:** the manual checks → T5-9. A plan source made of issues, other hosts and issue bodies stay in the
  issues brief's Deferred pile.
- **Deviations:**
  ```yaml
  - action: add
    target: T5-9
    change: run 5.8's manual checks on main after the merge
    rationale: the maintainer deferred them; /task add from Add to plan needs main's command
  - action: reshape
    target: docs/research/briefs/issues-design-brief.md
    change: a dated note for the sprint's decisions (placement, no section without a plan source, glab for every
      other host, memory only, the offer for github.com and gitlab.com)
    rationale: decisions taken during the sprint refine the brief's
  ```
- **Next hint:** 5.9's *Start a plan* is the way into issues for a repo with no plan source; its view work sits
  beside the *Issues* section.

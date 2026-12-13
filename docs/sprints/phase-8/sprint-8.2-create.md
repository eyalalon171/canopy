---
sprint: "8.2"
phase: 8
title: Create — a new project from the window, and help on a first run
status: planned
planned: 2026-12-11
opened:
closed:
branch: sprint-8.2-create
base:
depends_on: ["8.1"]
touches:
  - src/main/first-run.ts
  - src/main/first-run.test.ts
  - src/shared/first-run.ts
  - src/main/projects/create.ts
  - src/main/projects/create.test.ts
  - src/main/repos.ts
  - src/main/repo-store.ts
  - src/main/worktrees.ts
  - src/main/plans/start.ts
  - src/main/plans/start-ipc.ts
  - src/main/asks/start-session.ts
  - src/main/settings-store.ts
  - src/main/issues/cli.ts
  - src/main/index.ts
  - src/main/menu.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/FirstRunChecks.tsx
  - src/renderer/src/CreateProjectDialog.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/styles.css
  - e2e/create-project.spec.ts
  - e2e/startup.spec.ts
  - e2e/fake-agent/
  - plugin/skills/worktree/SKILL.md
  - README.md
  - docs/guide.md
  - docs/adr/0008-app-data-on-disk.md
  - docs/adr/0009-creating-worktrees.md
  - docs/adr/0014-what-canopy-may-write.md
  - docs/adr/0015-settings.md
  - docs/adr/0020-reading-issues.md
  - docs/research/briefs/projects-design-brief.md
  - CLAUDE.md
issues: []
---

# Sprint 8.2 — Create — a new project from the window, and help on a first run

- **Phase:** 8 — Projects
- **Artifact:** *Create a project* in the window. It asks for a name and makes `~/Canopy/<name>/main/` with
  `git init`, a starter `README` and `.gitignore`, and a first snapshot. The project shows in the sidebar by its name
  with a session ready, and *Claude's words* is on. A private GitHub or GitLab copy is made only when the user ticks
  it. Sprint 4.3's first-run pane becomes the welcome: with no projects it checks `claude`, git and now a git name
  and email, says how to fix what's missing, and offers *Create a project* and *Add project…*. Branches of a created
  project get their folders inside it, beside `main/`.
- **Goal:** someone who has never used git or a terminal gets from a fresh install to a project with Claude working
  in it, using only the window and the README.
- **Seed:** the [projects brief](../../research/briefs/projects-design-brief.md): decisions 4–7 (6 as amended
  2026-12-13), its accepted defaults, its pre-registered criteria for 8.2, and its *Touchpoints* marked 8.2. Built on
  sprint [4.3](../phase-4/sprint-4.3-first-run.md) (#109): `src/main/first-run.ts`, `src/shared/first-run.ts`,
  `FirstRunPane` in `src/renderer/src/FirstRunChecks.tsx`, and ADR 0015's first-run amendment.

### Decisions at planning (maintainer, 2026-12-11)

- **How Canopy knows a project's layout:** *Create* saves the layout in `repos.json`. Adding a folder named `main/`
  that sits directly inside the projects folder (*Settings*) is recognised too, so a project removed and added again
  keeps its layout. Any other folder named `main` stays an ordinary repo, named after itself.
- **Where first-run help shows:** with no projects yet, the window shows a welcome with the checks, *Create a
  project* and *Add project…*. *Amended 2026-12-13:* the checks run as the welcome opens, on *Check again*, and as
  the user opens *Create a project* (ADR 0015 amended, P10). *Add project…* runs no check: 4.3 already has *Start*
  say when `claude` is missing.
- **After 8.1** (`depends_on`). The dialogs use 8.1's table of words, and a created project turns on 8.1's
  *Claude's words*.
- **Sprint 4.3 builds part of this first** (maintainer, 2026-12-12): the checks that `claude` is installed and
  signed in, the git check and a `gh` check, in `src/main/first-run.ts`, shown in the empty pane, along with P1 (a)
  and (c)'s trials. P2 starts from what 4.3 left and adds the git name and email. P4's welcome replaces 4.3's pane.

### Decisions at the amendment (maintainer, 2026-12-13)

A review against what 4.3 shipped found the plan built a second copy of 4.3's checks, and broke ADR 0015 in two
places. The maintainer chose:

- **Missing git is fixed by copying, as in 4.3.** No button runs `xcode-select --install`: Canopy never installs
  anything and never runs a fix (ADR 0015). The brief's decision 6 is amended to match.
- **The online copy is offered when `gh` or `glab` is found, with no sign-in check.** `gh auth status` asks GitHub
  (ADR 0015, 4.3's Log), so nothing checks sign-in before the user ticks the box. A create or push that fails
  because the user is signed out says so after, with the sign-in command to copy. `glab` gets a `--version` check
  beside 4.3's `gh` one, after a trial (P1).
- **T1-18 comes first.** Every project 8.2 creates is a new folder, so its first session meets Claude's folder-trust
  prompt, which today shows under an *Idle* light. T1-18 (the trial, *Needs you*, an e1 check) is done before 8.2
  opens. 8.2 never answers or pre-trusts the prompt: trusting a folder writes `~/.claude.json`, which Canopy never
  writes (ADR 0003).
- **Extend 4.3, don't copy it.** The checks stay in `src/main/first-run.ts`, behind the window's `firstRunChecks`
  and `copyFirstRunFix`. The welcome is 4.3's `FirstRunPane` grown, not a new `Welcome.tsx`. Only creating a project
  is new code in main (`src/main/projects/create.ts`).

## Plan

- [ ] **P1 Trials, at the opening** (`CLAUDE.md`: trial while planning, and a CLI Canopy runs makes no call of its
  own). 4.3 measured the old (a) and (c): `claude auth status --json` makes no network call, and `xcode-select -p`
  never opens the installer (4.3's Log, P1). What's left goes in the Log:
  - (b) `gh repo create <name> --private --source <dir> --remote origin --push`, and `glab repo create <name>
    --private` followed by a push, in a throwaway project under `canopy-e1/`. The CLIs' update checks and telemetry
    are off (`GH_NO_UPDATE_NOTIFIER`, `GH_TELEMETRY=false`, `GLAB_CHECK_UPDATE=false`). The repos are made on the
    maintainer's account, only with their yes at the time, and deleted after. Write down what each CLI calls besides
    the host, whether `glab` sets `origin` by itself, and what each says and exits with when signed out (a
    `GH_CONFIG_DIR` and a `GLAB_CONFIG_DIR` that are empty), so P6 can tell that failure from others.
  - (d) `glab --version` with `GLAB_CHECK_UPDATE=false`, watched for network connections as 4.3 watched `gh`'s.
    If it calls out, the `glab` check is "found on the PATH" alone.
  - (e) `git config --get user.name` and `user.email`, run with the git 4.3's check found and a working folder
    outside any repo (the OS's temporary folder). Check on a temporary `HOME` that it reads what a new repo's first
    commit would (`~/.gitconfig`, `$XDG_CONFIG_HOME/git/config`, the system file), and that it writes nothing.
- [ ] **P2 The checks, in 4.3's module** (`src/main/first-run.ts`, `src/shared/first-run.ts`). Two checks are
  added to 4.3's four (`agent`, `signIn`, `git`, `gh`), each a fixed command with fixed arguments, never through a
  shell, in the scrubbed environment, with 4.3's 10 s limit:
  - **`gitIdentity`, a git name and email:** P1 (e)'s command, run only once the `git` check passed, with the git
    executable that check found. `gitCheck` keeps that file in main and never sends it to the window. On macOS that
    is a `git` other than `/usr/bin/git`, or the developer folder's `usr/bin/git`. The shim is never run, and a test
    proves it. The values themselves aren't sent to the window or kept, only whether both are set.
  - **`glab`:** found on the PATH, with `--version` as P1 (d) allows. It's optional, like `gh`.

  They run when ADR 0015 (as amended in P10) lets them: as the welcome opens while no project is listed, on *Check
  again*, and as the user opens *Create a project*. They never run on their own once a project is listed, and
  *Add project…* runs none.
- [ ] **P3 What a failed check offers**, in 4.3's shape (`FirstRunFix`: words, a command to copy through main, a
  page). Canopy runs none of them:
  - **git missing:** 4.3's row as it is (`xcode-select --install` to copy on macOS, the package-manager line and
    git's page on Linux), then *Check again*.
  - **no git name or email:** in the welcome, a note that *Create a project* asks for them. In the *Create* dialog,
    two fields. They're saved with `git config --local` in the new project only, and `~/.gitconfig` is never
    written.
  - **`claude` missing or signed out:** 4.3's rows (the install command and the sign-in steps).
  - A project is not made while git or `claude` is missing. A missing name and email can be filled in the dialog.
- [ ] **P4 The welcome is 4.3's pane, grown** (`FirstRunPane`, `src/renderer/src/FirstRunChecks.tsx`). With no
  projects in the sidebar, it shows the checks (P2) with their fixes (P3), then *Create a project* as its main button
  and *Add project…* beside it, in place of 4.3's line that points to *Add repository…*. It goes once a project is
  listed, and comes back if the list empties, as 4.3's pane does. The sidebar's add button becomes a menu with
  *Create a project…* and *Add project…*.
- [ ] **P5 *Create a project*.** The dialog runs the checks as it opens (P2), and shows a failed `agent`, `signIn`
  or `git` check with its fix, *Create* disabled until *Check again* passes. It takes a name, checked as a folder
  name: no `/`, no leading `.` or `-`, at most 64 characters, and nothing already at `<projects folder>/<name>`.
  Below the name are the git name and email fields when `gitIdentity` failed, and *Put a copy online* (unticked) with
  *GitHub* or *GitLab* for each of `gh` and `glab` found. *Create*, in main (`src/main/projects/create.ts`), with the
  git the check found:
  1. makes `<projects folder>/<name>/main/` and runs `git init -b main` there;
  2. writes a `README.md` with the project's name and one line on working in it with Canopy, and a `.gitignore` for
     OS files, `node_modules/` and `.env` (brief, *Accepted defaults*);
  3. runs `git config --local user.name/user.email` when the user filled them;
  4. runs `git add README.md .gitignore` and a first snapshot (`git commit -m "Start <name>"`);
  5. adds the project to the list with its layout saved (P7) and *Claude's words* on (8.1);
  6. starts a session in `main/`, with nothing typed. Its first screen is Claude's folder-trust prompt, under a
     *Needs you* light once T1-18 is done; the user answers it.

  A failure at any step says which step failed and leaves what was made, never deleting it. The criterion is
  `~/Canopy/<name>/main/` with its first snapshot, in the sidebar, with a session ready, within 10 s. Here *ready*
  means the session shows the trust prompt under *Needs you*.
- [ ] **P6 The online copy, only when ticked** (brief, decision 4). After P5's snapshot, main runs the user's own
  `gh` or `glab` to make a **private** repo named after the project, set `origin`, and back up `main` to it, as P1
  (b) found. Fixed arguments, no shell, and update checks and telemetry off (4.3's `ghEnv`, and
  `GLAB_CHECK_UPDATE=false`). Sign-in isn't checked first. A failure leaves the local project as it is and says why.
  When P1 (b)'s signed-out answer matches, it says the CLI isn't signed in and gives `gh auth login` or `glab auth
  login` to copy, through main as 4.3's fixes are, and says how to try again by asking Claude. Not ticked means no
  network call.
- [ ] **P7 The layout** (brief, decision 5; maintainer's decision above). `repos.json` keeps `layout: 'project'` for
  a created project (ADR 0008). It is also set when *Add project…* gets a folder named `main` directly inside the
  projects folder. Such a project:
  - is named after its parent folder (`my-app`), in the sidebar, in session names (`my-app-1.2`) and in the session
    API's `repos`;
  - gets each branch's folder at `<project folder>/<id or name>/`, beside `main/`, from `worktreeFolder`
    (`src/main/worktrees.ts`), which takes the repo's layout. Its callers are the *New session* dialog
    (`src/main/index.ts`), *Start* in *Plans* (`src/main/plans/start-ipc.ts`, with `itemFolderName`) and
    `start_session`'s and `start_sessions`' `new_worktree` (`src/main/asks/start-session.ts`), which 5.17 made agree
    with *Start*.

  Every other repo keeps `<repo>-<id>` beside it.
- [ ] **P8 The projects folder,** a setting in *Settings* → *General*: `~/Canopy` by default, changed with a folder
  picker and checked in main as an existing folder the user can write to (ADR 0015). Canopy makes `~/Canopy` only on
  the first *Create*.
- [ ] **P9 The plugin's `/canopy:worktree`** (brief, *Touchpoints*;
  `plugin/skills/worktree/SKILL.md`). In a project whose git folder is named `main` and sits in a folder of its own,
  it puts a branch's folder beside `main/`. Elsewhere it puts it at `<repo>-<id>`, as today. Since 5.16 this repo's
  workflow is the plugin's, so there is one copy to change.
- [ ] **P10 ADRs, `CLAUDE.md`, the brief and the docs.**
  - **ADR 0014** is amended: Canopy may create a project, meaning a new folder the user named under the projects
    folder, its `README` and `.gitignore`, `git init`, the first commit, and the project's own git name and email.
  - **ADR 0009:** branch folders inside a project (P7).
  - **ADR 0008:** the stored layout.
  - **ADR 0015:** the projects folder, and 4.3's first-run amendment extended: the `gitIdentity` and `glab` checks
    and what they run; that the checks also run as the user opens *Create a project*; and that *Create* runs `git`
    as P5 lists. It still never installs anything or runs a fix.
  - **ADR 0020:** `gh` and `glab` may also create a private repo and push to it, when the user ticks it.
  - **`CLAUDE.md`'s product rules:** *The first-run checks run only what ADR 0015 names* gains the two checks and
    *Create a project*'s opening. *Nothing leaves the user's machine* and the ADR 0020 rule gain the online copy.
    *The window reads and writes the user's files only as ADRs 0013 and 0014 allow* gains *Create*.
  - **The docs:** the README's first steps and the guide's *Before the first repo* paragraph start from *Create a
    project*, and `pnpm screenshots` adds the welcome and the dialog.
  - **The brief** gets a dated note with P1's verdicts.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` passes on the sprint PR's pushed head
- [ ] P2 (`src/main/first-run.test.ts`, 4.3's fake programs): `gitIdentity` passes with both set, fails with either
  missing, and isn't run when `git` failed. It runs the git `gitCheck` found, never `/usr/bin/git` on macOS, and no
  value reaches the window's result. `glab` found, missing, and run with `GLAB_CHECK_UPDATE=false`. One test runs
  the real `git` on a temporary `HOME`
- [ ] P5: *Create* on a temporary `HOME` and projects folder with the real `git` gives `main/` with one commit
  holding `README.md` and `.gitignore`, on branch `main`, and the project in `repos.json` with its layout. With the
  name and email filled, they are in `main/.git/config`, and the temporary `~/.gitconfig` is unchanged byte for byte
- [ ] P5: each refused name (a `/`, a leading `.`, a taken folder) is refused in main as well as in the dialog
- [ ] P6: with *Put a copy online* unticked, no `gh` or `glab` runs (a test double on PATH counts its runs). Ticked,
  the double receives exactly the fixed arguments, and no `auth status`. A double that answers as P1 (b)'s signed-out
  run did gives the sign-in command to copy
- [ ] P7: `worktreeFolder` gives `<project>/<id>` for a project and `<repo>-<id>` otherwise, for the dialog,
  *Start*, `start_session` and `start_sessions`. A `main` folder inside the projects folder is recognised on *Add
  project…*, and one elsewhere isn't
- [ ] e2e (`e2e/create-project.spec.ts`, fake `claude`, temporary `HOME`): the welcome shows with no projects, with
  *Create a project*. The checks show a missing git name, *Create* with the fields filled puts the project in the
  sidebar by its name with a session running, and a branch started from *New session* lands in
  `<project>/<name>/`. `e2e/startup.spec.ts`'s 4.3 tests are updated for the grown pane in the same commit

### Manual verification
- [ ] On the maintainer's Mac, *Create a project* makes `~/Canopy/<name>/main/` with its first snapshot, README and
  `.gitignore`, in the sidebar by its name, with a session showing Claude's folder-trust prompt under *Needs you*,
  within 10 s (brief's criterion)
- [ ] With git hidden from the PATH, no git name and email, and `claude` hidden or signed out (each on a temporary
  `HOME`), each is found and explained before anything is made, and the git fix is a command to copy. The name and
  email land in the project's own git config, and `~/.gitconfig` is unchanged (brief's criterion)
- [ ] The online copy ticked: a private repo through `gh` (and `glab` if available), with `origin` set and the first
  snapshot backed up, deleted after. With `gh` signed out, the failure names sign-in and copies `gh auth login`. Not
  ticked: no network call (brief's criterion)
- [ ] A branch started in a created project has its folder at `~/Canopy/<name>/<id>/`, and the sidebar and the
  session's name say the project's name, not `main` (brief's criterion)
- [ ] **After this sprint, the newcomer walk** (brief): on a fresh macOS account, with only the README, the
  maintainer creates a project, has Claude build a small page, and takes a snapshot and backs it up. Each stop and
  its cause are written down. It's Phase 8's *Done when*, and is run after the merge, on the release build as a
  stranger gets it (`CLAUDE.md`)

## Parallel work

- **T1-18** (the folder-trust prompt under *Idle*) is done before this sprint opens (maintainer, 2026-12-13). It
  changes what a light means, in the Claude adapter's state rule. P5's *ready* depends on it.
- **5.17 coordinated-start and 5.16 one-workflow are done** (🟢). 5.17 made `start_session`'s `new_worktree` folder
  `<repo>-<id>`, as *Start*'s, through `worktreeFolder`. P7 changes that function and its three callers. Since 5.16,
  the plugin's `worktree` skill is this repo's only copy (P9).
- **`src/main/asks/start-session.ts`** is shared with T5-71 (a start's branch name checked against `origin`) and
  5.25 docked-asks (asks' text and where they show). P7 changes only the folder `worktreeFolder` returns there. If
  either is open when this sprint opens, name the order then.
- **8.1 words** merges first (`depends_on`). Its sweep rewrites the strings of `FirstRunChecks.tsx`, the asks and
  the menus, so P4 and P5 write theirs from 8.1's table.
- **`src/shared/api.ts`, `src/preload/index.ts` and `src/main/index.ts`** get this sprint's calls in a block of its
  own (`docs/workflow.md` → *Every skill*).

## Open questions

- **The starter README's line:** settle the wording against 8.1's words at the opening.
- **A project's name with spaces** (`My App`): kept as the folder name, which git and the shells handle, or turned
  into `my-app` with the shown name kept in `repos.json`? The recommendation is to keep it and quote it.
  Settle it at the opening.

## Log

- 2026-12-11 — planned; seed: the projects brief (`docs/research/briefs/projects-design-brief.md`), the 8.2 row of
  the Execution queue. Layout and first-run placement decided (maintainer). Checked while planning, with local help
  only: `claude auth status --json` (2.1.345) has a `loggedIn` field; `gh repo create` takes
  `--private --source --remote --push`; `glab repo create` takes `--private` and `--remoteName`.
- 2026-12-12 — noted by sprint [4.3](../phase-4/sprint-4.3-first-run.md): P2 starts from `src/main/first-run.ts`
  (`firstRunChecks`, with the agent's part behind the adapter's `firstRun`, ADR 0004) and the window's
  `firstRunChecks` and `copyFirstRunFix` calls. P1 (a) and (c) are measured in 4.3's Log, on 2.1.346: `claude auth
  status --json` makes no network call, and `xcode-select -p`'s folder is trusted only once its `usr/bin/git` is an
  executable file. P1 (b) is still to do. P4's welcome replaces `FirstRunPane` (`src/renderer/src/FirstRunChecks.tsx`).
- 2026-12-13 — amended to build on 4.3 (maintainer's choices above). There's no installer button: git's fix is
  4.3's copy. The checks stay in `first-run.ts`, which gains `gitIdentity` (run with the git 4.3 found) and `glab`,
  and they run on *Create*'s opening, with ADR 0015 amended for it. The welcome is 4.3's pane grown. The online copy
  is offered when its CLI is found, with no sign-in check. T1-18 comes first. P1 keeps (b) and gains (d) and (e).
  The Linux git question is closed by 4.3's fix. `touches` now names 4.3's files and the folder callers.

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

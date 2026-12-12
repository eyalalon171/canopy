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
  - src/main/projects/
  - src/main/repos.ts
  - src/main/repo-store.ts
  - src/main/worktrees.ts
  - src/main/plans/start.ts
  - src/main/api/action-tools.ts
  - src/main/settings-store.ts
  - src/main/issues/
  - src/main/index.ts
  - src/main/menu.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/CreateProjectDialog.tsx
  - src/renderer/src/Welcome.tsx
  - src/renderer/src/SettingsView.tsx
  - e2e/create-project.spec.ts
  - e2e/fake-agent/
  - plugin/skills/worktree/
  - README.md
  - docs/guide.md
  - docs/adr/
  - docs/research/briefs/projects-design-brief.md
  - CLAUDE.md
issues: []
---

# Sprint 8.2 — Create — a new project from the window, and help on a first run

- **Phase:** 8 — Projects
- **Artifact:** *Create a project* in the window. It asks for a name and makes `~/Canopy/<name>/main/` with
  `git init`, a starter `README` and `.gitignore`, and a first snapshot. The project shows in the sidebar by its name
  with a session ready, and *Claude's words* is on. A private GitHub or GitLab copy is made only when the user ticks
  it. A first run with no projects opens a welcome that checks git, a git name and email, and `claude`, and says how
  to fix what's missing. Branches of a created project get their folders inside it, beside `main/`.
- **Goal:** someone who has never used git or a terminal gets from a fresh install to a project with Claude working
  in it, using only the window and the README.
- **Seed:** the [projects brief](../../research/briefs/projects-design-brief.md): decisions 4–7, its accepted
  defaults, its pre-registered criteria for 8.2, and its *Touchpoints* marked 8.2.

### Decisions at planning (maintainer, 2026-12-11)

- **How Canopy knows a project's layout:** *Create* saves the layout in `repos.json`. Adding a folder named `main/`
  that sits directly inside the projects folder (*Settings*) is recognised too, so a project removed and added again
  keeps its layout. Any other folder named `main` stays an ordinary repo, named after itself.
- **Where first-run help shows:** with no projects yet, the window shows a welcome with the checks, *Create a
  project* and *Add project…*. The checks run again in the *Create* dialog. *Add project…* checks only `claude`,
  which every session needs.
- **After 8.1** (`depends_on`). The dialogs use 8.1's table of words, and a created project turns on 8.1's
  *Claude's words*.
- **Sprint 4.3 builds part of this first** (maintainer, 2026-12-12): the checks that `claude` is installed and
  signed in, the git check and a `gh` check, in `src/main/first-run.ts`, shown in the empty pane, along with P1 (a)
  and (c)'s trials. P2 starts from what 4.3 left and adds the git name and email. P4's welcome replaces 4.3's pane.

## Plan

- [ ] **P1 Trials, at the opening** (`CLAUDE.md`: trial while planning, and a CLI Canopy runs makes no call of its
  own). Each result goes in the Log:
  - (a) `claude auth status --json` on 2.1.345, run with Canopy's scrubbed environment and watched for network
    connections. Canopy reads only its `loggedIn` field. If it calls out, the check falls back to `claude --version`
    alone, and the sign-in steps are shown as a hint.
  - (b) `gh repo create <name> --private --source <dir> --remote origin --push` and `glab repo create <name>
    --private` followed by a push, in a throwaway project, with the CLIs' update checks and telemetry off
    (`GH_NO_UPDATE_NOTIFIER`, `GH_TELEMETRY`, `GLAB_CHECK_UPDATE=false`). The repo is made on the maintainer's
    account, deleted after, and only with their yes at the time. Write down what each CLI calls besides the host,
    and whether `glab` sets `origin` by itself.
  - (c) On a Mac with the developer tools, write down what `xcode-select -p` returns. On Linux, what `git --version`
    returns. Then check from Apple's documentation, not by removing the tools, that `xcode-select -p` fails without
    them and never opens the installer dialog. Running `/usr/bin/git` does open it.
- [ ] **P2 The checks, in main** (`src/main/projects/`, brief decision 6). There are four checks:
  - **git:** on macOS, `xcode-select -p`, or a `git` on the login shell's PATH that isn't `/usr/bin/git`. On Linux,
    `git --version`. Nothing runs `/usr/bin/git` before the tools are installed.
  - **a git name and email:** `git config --global user.name` and `user.email`, read only.
  - **`claude` installed:** `claude --version`, with the *Which claude* setting.
  - **`claude` signed in:** as P1 (a) found.

  Each check is a fixed command with fixed arguments, never run through a shell. They run when the welcome or the
  *Create* dialog opens, and again on *Check again*.
- [ ] **P3 What a failed check offers.**
  - **git missing:** a button that runs `xcode-select --install`, which opens Apple's installer, then *Check again*.
    On Linux, the line for the user's package manager.
  - **no git name or email:** two fields in the *Create* dialog. They are saved with `git config --local` in the new
    project only. `~/.gitconfig` is never written.
  - **`claude` missing or signed out:** the install command and the sign-in steps, as text with a copy button.
    Canopy never runs an installer.
  - A project is not made while git or `claude` is missing. A missing name and email can be filled in the dialog.
- [ ] **P4 The welcome.** With no projects in the sidebar, the window shows the checks (P2) with their fixes (P3),
  *Create a project* and *Add project…*. It goes once a project is listed, and comes back if the list empties. The
  sidebar's add button becomes a menu with *Create a project…* and *Add project…*. *Add project…* checks only
  `claude`.
- [ ] **P5 *Create a project*.** The dialog takes a name, which is checked as a folder name: no `/`, no leading `.`
  or `-`, at most 64 characters, and nothing already at `<projects folder>/<name>`. Below the name are the git name
  and email fields when P2 found none, and *Put a copy online* (unticked) with *GitHub* or *GitLab* when that CLI is
  installed and signed in. *Create*, in main:
  1. makes `<projects folder>/<name>/main/` and runs `git init -b main` there;
  2. writes a `README.md` with the project's name and one line on working in it with Canopy, and a `.gitignore` for
     OS files, `node_modules/` and `.env` (brief, *Accepted defaults*);
  3. runs `git config --local user.name/user.email` when the user filled them;
  4. runs `git add README.md .gitignore` and a first snapshot (`git commit -m "Start <name>"`);
  5. adds the project to the list with its layout saved (P7) and *Claude's words* on (8.1);
  6. starts a session in `main/`, with nothing typed.

  A failure at any step says which step failed and leaves what was made, never deleting it. The criterion is
  `~/Canopy/<name>/main/` with its first snapshot, in the sidebar, with a session ready, within 10 s.
- [ ] **P6 The online copy, only when ticked** (brief, decision 4). After P5's snapshot, main runs the user's own
  `gh` or `glab` to make a **private** repo named after the project, set `origin`, and back up `main` to it, as P1
  (b) found. Fixed arguments, no shell, and update checks and telemetry off. A failure leaves the local project as
  it is, and the welcome text says how to try again by asking Claude. Not ticked means no network call.
- [ ] **P7 The layout** (brief, decision 5; maintainer's decision above). `repos.json` keeps `layout: 'project'` for
  a created project (ADR 0008). It is also set when *Add project…* gets a folder named `main` directly inside the
  projects folder. Such a project:
  - is named after its parent folder (`my-app`), in the sidebar, in session names (`my-app-1.2`) and in the session
    API's `repos`;
  - gets each branch's folder at `<project folder>/<id or name>/`, beside `main/`, from `worktreeFolder`
    (`src/main/worktrees.ts`). That covers the *New session* dialog, *Start* in *Plans* (`itemFolderName`) and
    `start_session`'s `new_worktree`, which 5.17 makes agree with *Start*.

  Every other repo keeps `<repo>-<id>` beside it.
- [ ] **P8 The projects folder,** a setting in *Settings* → *General*: `~/Canopy` by default, changed with a folder
  picker and checked in main as an existing folder the user can write to (ADR 0015). Canopy makes `~/Canopy` only on
  the first *Create*.
- [ ] **P9 The plugin's `/worktree`** (brief, *Touchpoints*). In a project whose git folder is named `main` and sits
  in a folder of its own, it puts a branch's folder beside `main/`. Elsewhere it puts it at `<repo>-<id>`, as today.
  After 5.16 this repo's own `/worktree` is the plugin's, so there is one copy to change.
- [ ] **P10 ADRs, `CLAUDE.md`, the brief and the docs.**
  - **ADR 0014** is amended: Canopy may create a project, meaning a new folder the user named under the projects
    folder, its `README` and `.gitignore`, `git init`, the first commit, and the project's own git name and email.
  - **ADR 0009:** branch folders inside a project (P7).
  - **ADR 0008:** the stored layout.
  - **ADR 0015:** the projects folder, and the checks of P2 with `xcode-select --install`.
  - **ADR 0020:** `gh` and `glab` may also create a private repo and push to it, when the user ticks it.
  - **`CLAUDE.md`'s product rules:** *Settings run only what ADR 0015 names* gains the first-run checks, and
    *Nothing leaves the user's machine* and the ADR 0020 rule gain the online copy.
  - **The docs:** the README's first steps and the guide start from *Create a project*, and `pnpm screenshots` adds
    the welcome and the dialog.
  - **The brief** gets a dated note with P1's verdicts.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` passes on the sprint PR's pushed head
- [ ] P2/P3: each check's result is tested from fixed command outputs. A test checks that `/usr/bin/git` is never run
  before `xcode-select -p` passes, and one runs the real `git` on a temporary `HOME`
- [ ] P5: *Create* on a temporary `HOME` and projects folder with the real `git` gives `main/` with one commit
  holding `README.md` and `.gitignore`, on branch `main`, and the project in `repos.json` with its layout. With the
  name and email filled, they are in `main/.git/config`, and the temporary `~/.gitconfig` is unchanged byte for byte
- [ ] P5: each refused name (a `/`, a leading `.`, a taken folder) is refused in main as well as in the dialog
- [ ] P6: with *Put a copy online* unticked, no `gh` or `glab` runs (a test double on PATH counts its runs). Ticked,
  the double receives exactly the fixed arguments
- [ ] P7: `worktreeFolder` gives `<project>/<id>` for a project and `<repo>-<id>` otherwise, for the dialog,
  *Start* and `start_session`. A `main` folder inside the projects folder is recognised on *Add project…*, and one
  elsewhere isn't
- [ ] e2e (`e2e/create-project.spec.ts`, fake `claude`, temporary `HOME`): the welcome shows with no projects. The
  checks show a missing git name, *Create* with the fields filled puts the project in the sidebar by its name with a
  session running, and a branch started from *New session* lands in `<project>/<name>/`

### Manual verification
- [ ] On the maintainer's Mac, *Create a project* makes `~/Canopy/<name>/main/` with its first snapshot, README and
  `.gitignore`, in the sidebar by its name, with a session ready, within 10 s (brief's criterion)
- [ ] With git hidden from the PATH, no git name and email, and `claude` hidden or signed out (each on a temporary
  `HOME`), each is found and explained before anything is made. The name and email land in the project's own git
  config, and `~/.gitconfig` is unchanged (brief's criterion)
- [ ] The online copy ticked: a private repo through `gh` (and `glab` if available), with `origin` set and the first
  snapshot backed up, deleted after. Not ticked: no network call (brief's criterion)
- [ ] A branch started in a created project has its folder at `~/Canopy/<name>/<id>/`, and the sidebar and the
  session's name say the project's name, not `main` (brief's criterion)
- [ ] **After this sprint, the newcomer walk** (brief): on a fresh macOS account, with only the README, the
  maintainer creates a project, has Claude build a small page, and takes a snapshot and backs it up. Each stop and
  its cause are written down. It's Phase 8's *Done when*, and is run after the merge, on the release build as a
  stranger gets it (`CLAUDE.md`)

## Parallel work

- **5.17 coordinated-start** (planned) changes `start_session`'s `new_worktree` folder to agree with *Start*'s
  `<repo>-<id>`. P7 builds on that rule, so 5.17 is expected to merge first (its place in the queue). If it hasn't,
  P7 takes over that change.
- **5.16 one-workflow** (planned) moves this repo onto the plugin's skills. P9 edits `plugin/skills/worktree/` after
  it, and 5.12 edits the same skill.

## Open questions

- **The starter README's line:** settle the wording against 8.1's words at the opening.
- **A project's name with spaces** (`My App`): kept as the folder name, which git and the shells handle, or turned
  into `my-app` with the shown name kept in `repos.json`? The recommendation is to keep it and quote it.
  Settle it at the opening.
- **Linux's git fix:** one line per package manager, or a link to git's download page? Settle it at the opening.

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

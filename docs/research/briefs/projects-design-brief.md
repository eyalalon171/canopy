# Projects and plain words — design brief

- **Produced by:** `/interview`, 2026-12-10, 4 rounds.
- **Subject:** Canopy for people who aren't programmers as well as for developers: creating a project from the
  window, help on a first run, and one plain vocabulary in place of git's jargon, in the window and in what Claude
  says.
- **Seed:** the maintainer's note: "we should add an option to 'create' instead of only adding repos - that will
  create a repo locally and can be worked on in canopy (added automatically of course). furthermore i think referring
  it each repo as repo is intimidating for people who arent programmers. we should call them 'Projects' or something
  alike, no? maybe we should also think about terms that we use and git and what would be more appropriate for non
  programmer".
- **Amends:** the [design brief](canopy-design-brief.md): its audience and its words (see *Touchpoints*).
- **Next step:** `/sprint-plan 8.1 words` with this brief as seed, after Phase 7 (see *Roadmap implications*).

## Terrain (what is physically here)

- **Load-bearing, shipped:**
  - The design brief is written for a developer: several VS Code windows, git worktrees, the `claude` CLI. Canopy
    adds an existing folder (*Add repository…*), names a repo after its folder, and makes a worktree as a sibling
    folder, `<repo>-<id>` (ADR 0009; sprint 5.5 named them after the item).
  - The window's text says *repository*, *repo*, *worktree*, *branch* and *commit* in about 40 places; the guide and
    README do throughout. The session API's tools say `repos` (ADR 0021).
  - Canopy writes only inside a session's folder, as ADR 0014 allows, and runs only what ADR 0015 names; `gh` and
    `glab` run read-only for issues (ADR 0020). Git's actions in the window (commit, push) are on hold in Deferred.
  - Claude Code's flags reach a session through the Claude adapter (ADR 0004), never through the user's settings
    (ADR 0003).
- **What a newcomer meets first** isn't a word:
  - installing `claude` and signing in;
  - on a fresh Mac, the first `git` opens Apple's "install developer tools" dialog;
  - a first commit fails with no git name and email set;
  - Claude's folder-trust prompt in every new folder, under an *Idle* light (T1-18, found by sprint 4.3's walk).
- **Shipped since (sprint 4.3, 2026-12-12, #109):** with no repo listed, the empty pane checks that `claude` is
  installed and signed in, that git is there and, optionally, `gh`, and gives each failed check a command to copy and
  *Check again* (`src/main/first-run.ts`, `FirstRunPane`; ADR 0015 amended). It never installs anything. 8.2 builds
  on it.
- **Words already taken:** *Checkpoint* is Claude Code's own `/rewind`; *Workspace* is Canopy's name for a session's
  pane (Phase 2); *Save* is ⌘S in *Files*; *Version* reads as a snapshot, not a parallel copy.
- **Comparable tools:** Figma serves designers and kept *branch* and *merge*, explained in plain words. Lovable, Bolt
  and Replit say *Project*, *version history* and *publish*. GitHub Desktop keeps git's words with explanations.
- **Claude speaks git** in the terminal beside the window ("I'll create a branch and commit"), so the window's words
  alone would disagree with it.

## Decisions

1. **Canopy is for developers and non-programmers alike, in one plain vocabulary** (maintainer). No switch between
   two sets of words: each word is plain but not wrong, and git's term is in its tooltip and the docs.
2. **The words are set C** (maintainer), checked against a mockup at 8.1's opening (decision 9):

   | Git | Canopy says |
   |---|---|
   | repository, repo | **Project** |
   | branch, and the worktree folder it's checked out in | **Branch** |
   | the default branch | **Main** |
   | commit | **Snapshot** |
   | push | **Back up** |
   | pull | **Get updates** |
   | pull request, merge request | **Review request** |
   | merge | **Merge into main** |

   *Worktree* leaves the window's words: a branch's folder is a detail of the branch.

   *Amended 2026-12-13 (maintainer):* Canopy's own words that show in the window, added since this brief
   (*batch*, *train*, *ask*, *gate*, *Hold*, *Put ahead*), are newcomers' jargon too. 8.1's mockup shows each with
   one or two plain names beside it, and the maintainer keeps or renames each. The picks are noted here. *Lead* stays
   (sprint 8.1, decisions at planning), and *Fly*'s name is picked there too. Code and the session API keep the
   current names.
3. **Claude's words can match**, a per-project setting (maintainer): Canopy passes the session a short instruction to
   use these words and avoid jargon, through the adapter, never in the user's settings. It is on for projects Canopy
   creates and off for existing ones until turned on.
4. **Create a project** (maintainer): a name, then a folder with `git init`, a starter `README` and `.gitignore`, and
   a first snapshot, added to the sidebar with a session ready. **An online copy is optional:** a GitHub or GitLab
   repo made through the user's own `gh` or `glab`, only when ticked. *Amended 2026-12-13 (maintainer):* the tick
   is offered when that CLI is found, with no sign-in check, since `gh auth status` asks GitHub (ADR 0015). A create
   or push that fails because the user is signed out says so after, with the sign-in command to copy.
5. **The layout** (maintainer): projects live under `~/Canopy/` by default, each in a folder of its own holding
   **`main/`**, the project's git folder, and **each branch's folder beside it**: `~/Canopy/my-app/main/`,
   `~/Canopy/my-app/t1-2/`. Another parent folder can be chosen. The project is named after its folder
   (`my-app`), not `main`, in the sidebar, in session names (`my-app-1.2`) and in the API.
6. **First-run help checks and guides** (maintainer): before creating, Canopy checks that git is installed, a git name
   and email exist, and `claude` is installed and signed in. It explains what's missing, and sets the git name and
   email **for that project only**, never in the user's global git config. It shows the `claude` install command and
   the sign-in steps; it never runs an installer. *Amended 2026-12-13 (maintainer):* it doesn't open Apple's
   developer tools installer either. git's fix is `xcode-select --install` to copy, as sprint 4.3 shipped and ADR
   0015 says (Canopy never installs anything and never runs a fix). The checks are 4.3's, extended
   (`src/main/first-run.ts`), and the git name and email are read with the git 4.3's check found, never macOS's
   `/usr/bin/git` shim.
7. **Snapshots and back ups are asked of Claude**, in the matched words; the window's git buttons stay deferred.
   Settled by the words (decision 2): the maintainer wanted the names decided before the buttons.
8. **A new Phase 8 — Projects, after Phase 7 (Fly) and before Phase 6 (Phone)** (maintainer), in two sprints: the
   words first, then creating a project, whose dialogs then use the words.
   *Amended 2026-12-19 (maintainer; the [phone brief](phone-design-brief.md)'s A11):* Phase 8 runs after Phase 6,
   so 8.1's words cover the phone's text too.
9. **The words are checked in a mockup at 8.1's opening** (maintainer): a static page of the sidebar, the *New
   session* dialog and *Changes*, with a switcher across the four sets of the interview (C, and A *Documents*, B
   *Drafts*, D *git, explained*), per `CLAUDE.md`'s rule for look questions.

## Accepted defaults (stated with veto; not vetoed)

- **Only words a person reads change.** Code, file formats, the session API's tool names and the ADRs keep git's
  words, which only developers and sessions read.
- The README and `docs/guide.md` are rewritten in the new words, and `pnpm screenshots` is rerun.
- An online copy is **private** by default. Making it is a network call the user asked for (`CLAUDE.md` → *Nothing
  leaves the user's machine*), with the CLI's own update checks and telemetry off, as for issues (ADR 0020).
- Matching Claude's words uses `--append-system-prompt`, after a one-session trial (below) and with an e1 check.
- The project's starter `README` holds its name and one line on how to work on it in Canopy; the `.gitignore` covers
  the usual junk (OS files, `node_modules/`, `.env`). Templates per kind of project are deferred.

## Pre-registered criteria

| Step | Criterion | Pass |
|---|---|---|
| 8.1 trial | `--append-system-prompt` with the words, one pinned session (`CLAUDE.md`: a trial never writes what every session reads) | Asked to "save my work and put it online", Claude says *snapshot* and *back up*; the instruction survives `/clear`, `/compact` and `--resume`; `~/.claude.json`'s keys unchanged |
| 8.1 | The window's visible text, read from the built app | No *repository*, *repo*, *worktree*, *commit*, *push* or *pull request* outside a tooltip or detail that explains it |
| 8.1 | The mockup | The maintainer confirms set C, or picks another, before any string changes |
| 8.2 | *Create a project* on a machine with git and a git identity | `~/Canopy/<name>/main/` with a first snapshot, the README and `.gitignore`, in the sidebar by its name, a session ready, within 10 s |
| 8.2 | Git missing; no git name and email; `claude` missing or signed out | Each found and explained before anything is made; the name and email land in the project's own git config, and `~/.gitconfig` is unchanged |
| 8.2 | The online copy ticked, then not ticked | Ticked: a private repo through `gh` or `glab`, `origin` set, the first snapshot backed up. Not ticked: no network call |
| 8.2 | A branch started in a created project | Its folder is `~/Canopy/<name>/<id>/`; the sidebar and the session's name say the project's name, not `main` |
| after 8.2 | **The newcomer walk:** the maintainer, on a fresh macOS account with only the README, creates a project, has Claude build a small page, takes a snapshot and backs it up | Done from the README alone; every word on the way is the new vocabulary or explained where it appears; each stop and its cause written down |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| A switch between plain words and git's words | Developers say the plain words cost them, in issues or in the maintainer's own use |
| Snapshot and back up buttons in the window (with the git actions already deferred) | The newcomer walk, or a user, finds asking Claude is where they stop |
| Templates per kind of project (a web page, a script) | Newcomers ask what to start with |
| Canopy running `claude`'s installer | The newcomer walk stops at installing `claude` |
| Making an existing folder with no git into a project | A user asks, or the maintainer does it by hand twice |
| The code and the session API renamed to *project* | A contributor is confused by the two words |

## Touchpoints (what the build must change on purpose, not drift from)

- **The design brief:** an amendment for the audience (decision 1) and the words (decision 2); its *Decisions* keep
  git's words where they describe mechanics.
- **ADR 0014 (8.2):** Canopy may create a project: a new folder the user named under a parent they chose, its
  `README`, `.gitignore`, `git init` and first commit, and the project's own git name and email.
- **ADR 0009 (8.2):** in a created project, a branch's folder is `<project folder>/<id>/` beside `main/`; elsewhere
  `<repo>-<id>` as today. Sprint 5.5's folder names (`src/main/plans/start.ts`) and `/worktree`'s (this repo's and the
  plugin's) follow the same rule.
- **ADR 0008 (8.2):** a project's name stored or taken from its folder's parent when the git folder is `main/`.
- **ADR 0015:** the projects folder, the per-project *Claude's words* setting (8.1), and the first-run checks Canopy
  runs. 4.3 named `claude --version`, `claude auth status --json`, git's checks (never `/usr/bin/git`) and `gh
  --version`. 8.2 adds a read of the git name and email with the git 4.3 found, `glab --version`, the checks' run
  as the user opens *Create a project*, and *Create*'s own `git` commands. Nothing runs `xcode-select --install`
  (decision 6, amended).
- **ADR 0020 (8.2):** `gh` and `glab` may also create a repo when the user ticks it, with fixed arguments.
- **ADR 0003 and 0004 (8.1):** `--append-system-prompt` passed by the Claude adapter; *Claude's extra arguments* refuse
  it as Canopy's own flag; a `pnpm e1 checks` scenario.
- **`CLAUDE.md`'s product rules:** *Settings run only what ADR 0015 names* gains the first-run checks; *Nothing leaves
  the user's machine* and the ADR 0020 rule gain creating an online copy when asked.
- **The workflow plugin:** its skills speak to the user in the matched words when the setting is on (the
  instruction covers it); `/worktree`'s folder rule as above.
- **Docs:** the README, `docs/guide.md` and the screenshots, in the new words.

## Roadmap implications

A new **Phase 8 — Projects**, after Phase 7 and before Phase 6 in the Execution queue (maintainer). *Amended
2026-12-13 (maintainer):* 8.1 also waits for 5.25 docked-asks, which rewrites the asks' text, and T1-18 (the
folder-trust prompt's light) is done before 8.2.

| Sprint | Ships |
|---|---|
| 8.1 words | The mockup of four sets; set C (or the pick) across the window, README, guide and screenshots; *Claude's words* per project, after its trial, with an e1 check; the design brief amended |
| 8.2 create | *Create a project*: the layout under `~/Canopy/`, the README, `.gitignore` and first snapshot, the optional online copy through `gh` or `glab`; first-run help; branch folders inside the project; ADRs 0008, 0009, 0014, 0015 and 0020 amended |

**Done when:** the newcomer walk passes.

## Success measures (pre-registered)

- The newcomer walk passes, and each stop it found is fixed or has a task.
- After two weeks of the maintainer's own use, no new word makes them look for the git term.
- No issue from a developer says a git word they needed is gone from the window.

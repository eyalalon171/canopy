# How the workflow skills work in any repo

Every skill in this plugin reads this file first. It says where the plan is, what the plan looks like, and how a
skill learns the rules that belong to the repo rather than to the workflow.

## The repo's own rules come first

Before doing anything, read the repo's own instructions: `CLAUDE.md` (and any nested ones that apply), `AGENTS.md`,
`CONTRIBUTING.md`, and the README's section on contributing, whichever exist. **Where they say something different
from a skill, the repo wins.** The skills describe a workflow; the repo decides how it is tested, how commits are
written, and what may be pushed.

**A repo may keep its workflow rules in a file of their own**, linked from those instructions (a *Workflow* heading
in `CLAUDE.md` that points to `docs/workflow.md`, for example). When it does, each skill also reads that file's part for every
skill and its own section (headed with the skill's name, `## sprint-close`), and the file wins as the repo's rules
do. A repo with no such file reads as above.

A skill needs a few of the repo's rules. Look each one up where it is likely to be written. When it isn't written
anywhere, propose the most likely answer from what's in the repo (its scripts, its CI config, `git log`), ask once,
and offer to record the answer in the repo's `CLAUDE.md` under a *Workflow* heading so it isn't asked again. Never
write it there without a yes.

| Rule | Where to look | Default when the user has no preference |
|---|---|---|
| **Default branch** | `git symbolic-ref --short refs/remotes/origin/HEAD`, else `main` or `master` | the one that exists |
| **The check** run before calling work done | `CLAUDE.md`, `CONTRIBUTING.md`, `package.json` scripts, a `Makefile`, the CI config | ask |
| **What CI runs, and when** | `.github/workflows/` or the repo's CI config | run the check before a PR is marked ready |
| **The gate** a PR (or a batch's train) passes before its merge | `CLAUDE.md`, `CONTRIBUTING.md`, the CI config | the whole check, end-to-end tests included, on the PR's pushed head (or the train's commit), and the CI runs a push or a run on demand starts there |
| **Files every branch adds to** (a registry, an API list, a stylesheet, shared test helpers) | the repo's rules | the files most merged branches touched (`git log --name-only` of the last merges), named in each boundary with an owner |
| **Commit messages** | `CONTRIBUTING.md`, `CLAUDE.md`, then the style of `git log --oneline -20` | the plan prefixes below, and the repo's style for the rest |
| **Who commits, pushes and merges** | `CLAUDE.md` | commit only when the user asks; push, open PRs and merge only when asked; never merge on your own |
| **Merge style** for sprint and task PRs | `CLAUDE.md`, `CONTRIBUTING.md` | a merge commit, which keeps a sprint's logical commits |
| **Decision records** | a folder such as `docs/adr/` or `docs/decisions/` with an index | none: skip every step about them |
| **Design briefs** | an existing folder of briefs | `docs/research/briefs/` |
| **Is the repo public?** | `gh repo view --json visibility` | treat it as public |

**Plan prefixes for commits**, unless the repo has its own: `sprint <id> plan:`, `sprint <id> open:`,
`sprint <id> close:` for a sprint file and its roadmap rows; `roadmap:` or `task:` for task rows. Inside a sprint
branch, the work itself uses the repo's own prefixes.

## Where the plan is

- **The roadmap** is `docs/roadmap.md` unless the repo says otherwise. If it isn't there, look for a Markdown file
  with both `## Phase overview` and `## Execution queue` (`git grep -l -i '^## execution queue'`). If there is
  none, a skill that writes to the plan offers `/canopy:plan-init`, which drafts one from what the repo has, or to
  start one from the shape below, and stops if the user declines.
- **Sprint files** are where the roadmap's sprint links point; by convention
  `docs/sprints/phase-<phase>/sprint-<id>-<slug>.md`. A new one starts from the repo's own template if it has one
  (often `docs/sprints/_template.md`), otherwise from `${CLAUDE_PLUGIN_ROOT}/reference/sprint-template.md`.

## A repo with several plans

A repo may keep more than one roadmap: a product's and an operations one, say. The first is the repo's plan as above;
each other one has a **key**, a short lowercase name (`ops`) that is never `t` followed by digits.

- **Finding them.** Inside Canopy, its `repos` tool lists each repo's plan and, as `morePlans`, the others with their
  files and keys; its `plan` tool reads one by `key`. Outside Canopy, the repo's own instructions name them (a list in
  `CLAUDE.md`, say). When neither says, the repo has one plan: the first found as above. If that search finds several
  roadmaps, ask which one this work belongs to, and offer to record the list in `CLAUDE.md` under *Workflow*.
- **Ids inside a plan's own files are bare** (`1.2`, `T1-3`), as in a one-plan repo. **Outside them, an item of a
  keyed plan is named with its key**: `ops-1.2`, `ops-T1-3`, in arguments, branch names, commit prefixes, messages
  and Canopy. A bare id is always the first plan's.
- **Numbering is per plan:** the next id is one more than the highest ever used in that plan, its sprint files and
  its own branches. The first plan's `1.2` and the ops plan's `1.2` are two items.
- **Branches carry the key:** `sprint-ops-1.2-<slug>`, `task-ops-t1-3-<slug>`; a worktree folder `<main>-ops-1.2`.
  A branch named for a keyed item belongs to that plan only; a bare one to the first plan only.
- **Sprint files** of a keyed plan are where its own links point, relative to its own roadmap's folder.
- **`depends_on`** names items of the sprint's own plan, by their bare ids.
- **Adding a new item** (a task, a planned sprint, an issue added to the plan) to a repo with several plans: ask
  which plan, the first one recommended, unless the request or an argument's key already says.
- **Commit prefixes** use the keyed id: `sprint ops-1.2 open:`.

## What the plan looks like (Canopy's plan format, version 1)

Canopy shows the plan in its *Plans* view, so a skill keeps every row readable. What Canopy relies on:

- **Roadmap sections**, second-level headings matched without regard to case, in any order: `## Phase overview`,
  `## Execution queue`, `## Phases`, `## Deferred`, `## Changelog`. Text and other headings between them are free.
- **Tables** are pipe tables, read by their header names; extra columns are free and kept as they are. A `|` inside
  a cell is written `\|`.

  | Table | Columns read (required in **bold**) |
  |---|---|
  | Phase overview | **`#`**, **`Phase`**, **`Status`**, `Done when`, `Ships` |
  | Execution queue | **`Sprint`**, **`Status`**, `Notes` |
  | A phase's sprints | **`Sprint`**, **`Status`**, `Focus` |
  | A phase's tasks | **`Id`**, **`Task`**, **`Status`**, `Next step` |
  | Deferred | **`Item`**, **`Trigger`** |

- **Phases** under `## Phases`: a heading `### <n> — <name>` per phase, each with an optional sprints table (its
  header has `Sprint`) and an optional tasks table (its header has `Id`).
- **Status marks** start a status cell; anything after the mark is a note: ⚪ planned, 🟡 in progress, 🟢 done,
  ⏸ on hold, ✖ dropped.
- **Sprint ids** are `<phase>.<n>`, **task ids** `T<phase>-<n>`; `<n>` counts from 1 within the phase and is **never
  reused**, so the next one is one more than the highest ever used: in the roadmap, in sprint files, and in branch
  names on every branch.
- **A deeper sprint id** (`2.4.1`, `2.4.1.2`) numbers a sprint under the one it extends. It is a sprint of its own,
  with its own row, status, file (`sprint-2.4.1-<slug>.md`) and branch (`sprint-2.4.1-<slug>`), and Canopy shows it
  under that sprint. **Use one only when the user gives it**, as an argument or in the request; a new sprint
  otherwise gets the next `<phase>.<n>`. Counting that next `<n>` reads only an id's second number: `2.4.1` marks `4`
  as used and is never a higher `<n>`. A given deeper id must be free like any other: no row, sprint file or
  `sprint-<id>-*` branch has it. In these skills `<id>` is a sprint's id at any depth.
- **A sprint cell** is the id and a slug, linked to its file when it has one: `[2.4 settings](sprints/phase-2/sprint-2.4-settings.md)`.
  The link is relative to the roadmap's folder.
- **Changelog** entries are `### <YYYY-MM-DD> — <title>` with a list under each, newest first.
- **Two optional parts Canopy doesn't read**, kept by the skills: a `## Problems` section of bug classes, and a
  Changelog archive file beside the roadmap (*Recording what happened*, below).
- **A sprint file** has front matter with `branch:`, a `## Plan` whose checkboxes (`- [ ]`, `- [x]`) count as its
  progress, and a `## Log` whose last top-level item is its latest news. **Its `touches:` names files, not
  folders**: Canopy tells a session each file it edits that another open sprint's `touches` lists, and a folder
  there warns on files that sprint never changes.
- **Branches:** a sprint's is `sprint-<id>-<slug>`, a task's `task-<id in lower case>-<slug>` (`task-t2-16-wrap-files`);
  a keyed plan's carry its key (above).

The full description is [Canopy's plan format](https://github.com/eyalalon171/canopy/blob/main/docs/plan-format.md). A row Canopy can't read shows in its view as a
problem, so after editing the roadmap, re-read the rows you touched: every cell present, a known status mark, a
valid id.

## Reading state means reading every open branch

Several sprints and tasks may be open at once, each on its own branch. Reading the plan's state means the default
branch plus every unmerged `sprint-*` and `task-*` branch, and every planning branch (a lead's `plan-<date>`, which
carries planned sprints and rows until it merges), local and remote, a keyed plan's included
(`git show <branch>:<path>`). A branch is merged when its PR is: `gh pr list --state merged --head <branch>` on
github.com, `glab mr list --merged --source-branch <branch>` on GitLab, with the CLI for the host of `origin`
(`git remote get-url origin`). `git branch --merged` misses squash merges, so use it only when neither CLI is
available, and say so.

**Each sprint or task edits only its own roadmap rows**, so merges conflict only in the Changelog and shared tables,
where both sides are kept.

**A change to what a shared type's fields mean greps every open branch for code that builds one**, and names what it
finds in its boundary: a trial merge sees no conflict when the type itself is unchanged.

**In a lead's batch** (`/canopy:batch`), **only the lead edits the roadmap**, on its own branch, which merges last:
each item's 🟡 and 🟢 rows, the batch's Changelog lines, the follow-up rows and the batch's manual-check row.
Workers edit only their own sprint files and send the lead their rows and Changelog lines. **The user's *Confirm* at
the batch's start covers each worker's commits, the pushes of its own branch and its draft PR**, which it makes with
no ask; merging, deleting a branch and removing a worktree still wait for the user. Two branches changing
neighbouring rows of a table conflict, and keeping both sides duplicates the rows.

**A worker's close in a batch** (`/canopy:task close`, `/canopy:sprint-close`) checks its own change, and the train's
gate checks the whole once:

- **It runs the repo's check narrowed to the files it changed**, where the repo's tools can (its type checker, linter
  and formatter on those files, and the tests related to them), on **every file it changed**, data, style and fixture
  files included, never a list cut to one language's files: a test that reads a changed stylesheet runs only that
  way. A change to the test runner's own config runs the whole unit suite. When the tools can't narrow, or the
  repo's check takes a minute or two, it runs the whole check. The end-to-end tests are the ones its boundary names.
- **A change that may behave differently on another platform the gate covers** (a shell script, a socket, a CLI's
  output read) runs that platform's check before *ready*, when the repo has a way to run it locally; its boundary
  says so.
- **A test that fails in its runs is the branch's until it fails without the change**: passing alone is no evidence
  of a flake. It runs the same run with its change taken out before calling it one.
- **A documentation-only commit after its passed check** (its sprint file's close, a decision record's status) runs
  only the format check on the changed files before reporting `gate` again.

## Recording what happened

**Every skill that writes a roadmap row or a Changelog line follows these rules**, and `/canopy:record` applies them
to an event that happens outside a skill: a reply came, a decision was made, something is now owed. They keep the
plan a session reads to what is true now, and each event written once.

- **A row holds current state; the Changelog holds the history.** A state cell (a status's note, a task's `Next
  step`, a sprint's `Notes` or `Focus`) is **replaced, never appended to**: a sentence or two, about 300 characters,
  saying where the item stands and what comes next. How it got there goes in the Changelog. **A done row is one
  line**: its outcome, the date and its pull request (`fixed: … Done <date>, #<PR>`).
- **An event writes one Changelog line**, under the day's entry of its plan: the top entry when it is today's,
  whatever its title, else a new `### <today> — <title>` entry above it. A skill that opens an entry of its own (a
  sprint's open or close, a batch's close) does the same: its title only when it is the day's first. One entry a day,
  its lines one per event, keeps the Changelog's entries to days. A row's new state and the line that says how it changed are the one
  event; the same event is never a second line elsewhere in the Changelog.
- **A follow-up says what was seen and where**: the test and its run, the walk's step, the log line, the review's
  finding. It names **its class**, as `class <slug>` in its `Source` cell when the repo keeps `## Problems` (below),
  or says `no class`. While it rests on one sighting its status is **`⚪ unconfirmed`**: a row whose fix would be
  "only if it happens again" is written so, not as work to do. A second sighting, a reproduction or a failing test
  makes it plain ⚪.
- **A follow-up closes with an outcome word first**: `fixed`, `no change` (looked into, nothing to change), `not
  reproduced` or `duplicate of <id>`, then its date and pull request. The last three are false positives, which a
  batch's retro counts.
- **A row that only waits on a condition** ("if it happens again", "when a repo needs it", "at the next upgrade")
  goes to `## Deferred`, the condition as its trigger, not into the tasks. When the trigger fires, `/canopy:task add`
  moves it back.

### Bug classes: `## Problems`

A repo may keep a `## Problems` section in its roadmap: **one table, a row per bug class**, a kind of fault that came
back in more than one follow-up. Canopy's *Plans* doesn't read it (an unknown section is free); the skills do.

| Class | Cause | Guard | Status |
|---|---|---|---|
| `stale-cache` | A cached value is read after the file it came from changed | T3-12 | 🟡 guard open |

- **`Class`** is a short kebab-case slug, chosen when the class is written and never reused for another; **`Cause`**
  one sentence; **`Guard`** its guard row's id, or `none`; **`Status`** a status mark: ⚪ while it has no guard row, 🟡
  while its guard is open, 🟢 once the guard is done, ✖ when the class turned out not to be one.
- **A follow-up names its class in its `Source` cell**, `class <slug>`, beside any issue there (`#12, class
  stale-cache`). A repo with no `## Problems` gets the section, after asking, when its first class is written.
- **A class's second follow-up is written with a guard row beside it**: a test, a lint rule or one shared helper
  that would have caught this case and the next, not only this case's fix. A follow-up that repeats an earlier one
  with `no class` makes the class: its row here, both follow-ups naming it, and the guard row.
- **`/canopy:plan-batch` puts an open guard in the batch ahead of more fixes in its class.**

### The Changelog archive

**The Changelog keeps its newest 25 entries.** At a lead's batch close (`/canopy:batch`) the older ones move to an
archive file beside the roadmap, `changelog-archive.md` unless the repo's rules name another: plain Markdown, the same
`### <date> — <title>` entries, newest first, the ones just moved on top. Nothing reads it but a person or a session
looking something up; Canopy's *Plans* doesn't. **Done rows stay in the roadmap**, one line each, since ids are
counted from it and *Plans* lists done rows from it.

## Rules every skill keeps

- **Never destroy work.** No stash, discard, `reset --hard`, force-push, branch deletion or `git worktree remove
  --force` without the user's explicit yes. Switch branches only with a clean tree.
- **Questions with a small set of answers** go through `AskUserQuestion`, the recommended option first.
- **Propose, then act** for anything of several steps: state the plan and wait for a go-ahead.
- **Dates are absolute** (`YYYY-MM-DD`).
- **Before calling anything done, check the evidence** (a commit, a merged PR, a passing check) and say what was
  checked. **A test of a fix is run once with the fix taken out, and must fail**: one that passes either way tests
  something else.
- **Read a check's exit code, not its trimmed output**: `<check> | tail` exits with `tail`'s 0. End with `; echo $?`,
  or write the output to a file and read its end. **A check and what follows it are chained with `&&`**, never `;`,
  so a failed check never pushes.
- **Scan what you add** for secrets and personal data before it is committed (the list is in the `commit-message`
  skill), the more so when the repo is public.

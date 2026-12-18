# Canopy's plan format

A repo can keep its plan in Markdown that Canopy reads: a roadmap file and a file per sprint, committed with the
code. Canopy's *Plans* view shows that plan as the default branch has it, with each open branch's changes over it.
This page names everything Canopy relies on. Everything it doesn't name is house style: write it however you like.
Canopy's own [`docs/roadmap.md`](roadmap.md) and [sprint files](sprints/) follow it, and are the example to copy.

**Keeping a plan in the format:** Canopy's [workflow plugin](../plugin/README.md) gives a repo's sessions skills that
write it (`/canopy:task`, `/canopy:sprint-plan`, `/canopy:sprint-start` and the rest), and `/canopy:plan-init` drafts
a first roadmap for a repo that has none. Turn it on per repo in
*Settings* → the repo's page → *Workflow plugin* ([guide](guide.md#the-workflow-plugin)).

The format is version 1. [ADR 0018](adr/0018-plan-format.md) records why it looks this way.

## Turning it on

Canopy reads nothing until a repo's *Plan source* is set to *Canopy format* in *Settings* → the repo's page. The
path is relative to the repo's folder, `docs/roadmap.md` by default. When the default file has the
[headings](#the-roadmap) *Phase overview* and *Execution queue*, the repo's page offers to turn the source on.

A repo with [several plans](#several-plans) lists the others under *Other plans* on the same page, each with its
key. The page also offers each committed Markdown file on the default branch that has both headings, looked for in
the whole repo, in `docs/` only or in a folder you name (*Look for plans in*).

## The roadmap

One Markdown file. Canopy reads these second-level headings, in any order. Any other heading and any text between
them is free.

| Heading | Holds |
|---|---|
| `## Phase overview` | A table of phases |
| `## Execution queue` | A table of sprints, in the order they're worked |
| `## Phases` | A third-level heading per phase, each with an optional table of its sprints and a table of its tasks |
| `## Deferred` | A table of deferred items, each with the trigger that brings it back |
| `## Changelog` | A third-level heading per entry, newest first |

Headings are matched without regard to case. A section that's missing is read as empty; only *Phase overview* and
*Execution queue* are needed for Canopy to offer the source.

### Tables

Tables are GitHub's pipe tables: a header row, a separator row, then one row per item. Canopy finds a column by its
header's name, without regard to case, so columns may come in any order, and **a column Canopy doesn't name is
ignored**. A `|` inside a cell is written `\|`.

| Table | Columns Canopy reads (required in **bold**) |
|---|---|
| Phase overview | **`#`** (the phase number), **`Phase`** (its name), **`Status`**, `Done when`, `Ships` |
| Execution queue | **`Sprint`**, **`Status`**, `Notes` |
| A phase's sprints | **`Sprint`**, **`Status`**, `Focus` |
| A phase's tasks | **`Id`**, **`Task`**, **`Status`**, `Next step`, `Source` |
| Deferred | **`Item`**, **`Trigger`** |

A row Canopy can't read, such as one with a cell missing, without an id, or with a status it doesn't know, shows
in the view as a problem with its file and line. The rest of the plan is still read.

### Phases

Under `## Phases`, each phase is a heading `### <n> — <name>`, where `<n>` is the phase number from the overview (a
`-` works as well as the `—`). Inside it, the table whose header has `Sprint` lists the phase's sprints, and the
table whose header has `Id` lists its tasks. Either may be left out. Text around them is free.

### Status marks

A status cell starts with one of five marks. Anything after the mark is a note, shown beside it: `🟢 sprint 2.4`
says the task was done in that sprint.

| Mark | Means |
|---|---|
| ⚪ | Planned |
| 🟡 | In progress |
| 🟢 | Done |
| ⏸ | On hold |
| ✖ | Dropped |

An **open task** is one neither done nor dropped. A done sprint is folded away in the view.

### Sprints

A sprint's id is `<phase>.<n>`, with `<n>` counting from 1 within the phase and never reused. A sprint numbered under
another adds further levels, as many as it needs: `2.4.1` and `2.4.2` under `2.4`, `2.4.1.1` under `2.4.1`. Each
such id is a sprint of its own, with its own row, status, file and branch (`sprint-2.4.1-<slug>`); it belongs to the
phase its first number names. *Plans* shows it under the nearest sprint its id extends that the plan lists, or on its
own when there's none. A level is digits only: `2.4.` and `2.4.x` aren't sprints.

A sprint cell is the id and a short slug, `2.4 settings`, and links to the sprint's file when it has one:
`[2.4 settings](sprints/phase-2/sprint-2.4-settings.md)`. The link is relative to the roadmap's folder and must stay
inside the repo. A sprint without a link has no file yet. The same sprint may appear in the queue and in its phase's
table; the queue gives the order, and either may give the status (the queue's wins when they differ).

### Tasks

A task's id is `T<phase>-<n>`, with `<n>` counting from 1 within the phase and never reused: `T2-16`.

A task names an issue in its `Source` cell, as `#<n>`: `#12`, or `#12, #15`. Only that cell counts (see
[Issues](#issues)).

### Deferred

Each row is an item and its trigger. An item is known by its text, so rewording one reads as removing it and adding
another.

### Changelog

Each entry is a heading `### <YYYY-MM-DD> — <title>` followed by a list. Entries are newest first; the view shows
the first five.

## Sprint files

A sprint's file is the one its cell links to. By convention it's `docs/sprints/phase-<phase>/sprint-<id>-<slug>.md`.
Canopy reads these things from it:

- **Front matter** (optional), between `---` lines at the top: `branch:` names the sprint's branch. Other keys are
  free, and a `#` after a value starts a comment.
- **`## Plan`:** each checkbox in its list, `- [ ]` or `- [x]` at any depth, counts towards the sprint's progress
  (ticked out of total). Checkboxes in other sections don't count.
- **`## Log`:** its last top-level list item is shown as the sprint's latest news.
- **`issues:`** in the front matter (optional) lists the issues the sprint works on: `issues: [12, 15]`, or one
  `- 12` per line below `issues:`.
- **`depends_on:`** in the front matter (optional) lists the sprints that must merge first: `depends_on: [5.6, 2.14]`,
  or one `- 5.6` per line below it; a deeper id counts too (`2.4.1`). A batch's merge order waits on each until it
  merges ([ADR 0023](adr/0023-merge-order.md)). The ids are sprints of the same plan; in a repo with
  [several plans](#several-plans), a keyed id (`ops-1.2`) here names nothing.
- **`touches:`** in the front matter (optional) lists the files and folders the sprint changes, relative to the repo's
  folder, one `- src/main/batch/` per line below it (or `[a, b]`). A folder ends in `/` and covers everything in it.
  Canopy reads it from the sprint file on the sprint's own branch, and warns a session that edits a file another open
  sprint branch lists, when the session's own sprint doesn't list it too ([ADR 0022](adr/0022-messages-between-sessions.md),
  amended 2026-12-11). An absolute path, one with `..`, and a glob are left out.

## Issues

With a repo's *Issues* setting on, *Plans* shows its open issues beside the plan and links the two both ways
([ADR 0018](adr/0018-plan-format.md), noted 2026-12-09). The plan names an issue in two places only:

- a task's `Source` cell: each `#<n>` in it;
- a sprint file's front matter `issues:`.

A `#<n>` anywhere else names nothing: other cells cite pull requests the same way (`Done in #28`), and GitHub numbers
issues and pull requests from one sequence.

## Branches

Canopy reads the plan on every local branch not merged into the default branch, and names the branch beside each
row it changed. A branch for one item is named so Canopy can tie it to that item:

| Work | Branch | Example |
|---|---|---|
| A sprint | `sprint-<id>-<slug>`, or the sprint file's `branch:` | `sprint-2.4-settings`, `sprint-2.4.1-import` |
| A task | `task-<id in lower case>-<slug>` | `task-t2-16-wrap-files` |
| A keyed plan's item | the same with `<key>-` before the id ([several plans](#several-plans)) | `sprint-ops-1.2-backups` |

A sprint's slug in a branch name has its spaces as `-`: `2.5 git history` is `sprint-2.5-git-history`. A task's slug is
the first words of its text, lower case, at most five words and 40 characters, without a filler word (`a`, `an`,
`the`, `of`, `to`, `and`, `for`, `in`, `on`, `with`) at its end: T1-11 *Make `pnpm e1` watch the …* is
`task-t1-11-make-pnpm-e1-watch`.

## Several plans

A repo may keep more than one roadmap, each in this format with its own sprint files: a product roadmap and an
operations plan, say. The first plan is written as everything above says. **Each other plan has a key**: lowercase
letters and digits, starting with a letter, at most 10, unique in the repo, and not a `t` followed only by digits
(`t1` would make `task-t1-t1-3-…`). The key is set beside the plan's path in Canopy, not in the file, so a plan
moved to a repo of its own reads there as a first plan, unchanged.

A keyed plan's files are written exactly as a first plan's: its ids are bare inside them (`1.2`, `T1-3`), and its
`depends_on:` names its own sprints. Ids from two plans may be the same; the key tells them apart wherever an id
names an item outside its own plan's files: in branch names, session names, typed commands and Canopy's session API.
There, the item is `<key>-<id>`:

| Item | First plan | Plan keyed `ops` |
|---|---|---|
| A sprint | `1.2` | `ops-1.2` |
| A task | `T1-3` | `ops-T1-3` |
| A sprint's branch | `sprint-1.2-<slug>` | `sprint-ops-1.2-<slug>` |
| A task's branch | `task-t1-3-<slug>` | `task-ops-t1-3-<slug>` |

A branch named for an item with a key is tied to the plan with that key, and one named for an item without a key to
the first plan: its changes show over that plan only. Any other branch shows over every plan it changes. The key
comes before the id because a branch name can't hold `:`. A sprint file's `branch:` still names its branch, whatever
the name; in a keyed plan's file it is written keyed (`sprint-ops-1.2-<slug>`), or the branch is taken for the first
plan's.

## Parts Canopy doesn't read

Two parts the workflow plugin's skills keep are named here so a repo knows they're safe; Canopy reads neither, and a
plan without them reads the same ([ADR 0018](adr/0018-plan-format.md), noted 2026-12-18):

- **`## Problems`** in the roadmap: one table of bug classes, `Class` (a kebab-case slug), `Cause` (a sentence),
  `Guard` (its guard row's id, or `none`) and `Status` (a status mark). A task names its class in its `Source` cell as
  `class <slug>`, beside any `#<n>`; only the `#<n>` names an issue. This is not the problems *Plans* shows, which are
  rows it couldn't read.
- **A Changelog archive**, a Markdown file beside the roadmap (`changelog-archive.md` by default) with the entries
  past the roadmap's newest 25, in the same `### <YYYY-MM-DD> — <title>` form, newest first.

## What's free

Everything else: the text above and between sections, other sections, extra columns (this repo's `Source` and
`Due`), the wording in any cell, the notes after a status mark, and the shape of a sprint file beyond its front
matter's `branch`, its *Plan* checkboxes and its *Log* list.

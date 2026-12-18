# 0018 — Canopy's plan format, and plan sources

- **Status:** Accepted (2026-12-07, maintainer)
- **Date:** 2026-12-07
- **Sprint / PR:** [5.1](../sprints/phase-5/sprint-5.1-plans-view.md)

## Context

Phase 5 ([plans brief](../research/briefs/plans-design-brief.md)) gives Canopy a view of each repo's plan: its phases,
sprints, tasks, Deferred pile and Changelog, across the repo's open branches. Later steps start sessions from the
plan's items (5.2) and give sessions a plugin that keeps a plan (5.3). So the plan is read by Canopy, written by people
and by Claude, and kept in git with the code.

This repo already keeps such a plan: `docs/roadmap.md`, a file per sprint, a branch per sprint or task, and each
branch editing only its own rows. Nothing wrote down which parts of that a program can rely on. Once Canopy reads
other repos' plans, and other people write files for it, that becomes a contract: changing it breaks their files.

The brief also names other places a plan could live later: GitHub Issues, or a plain Markdown file. Those aren't built
now (*Deferred*), but the code that reads a plan shouldn't assume there's only one way.

## Decision

- **The format is published** as [`docs/plan-format.md`](../plan-format.md), version 1. It names what Canopy reads:
  - the roadmap's second-level headings (*Phase overview*, *Execution queue*, *Phases*, *Deferred*, *Changelog*);
  - each table's columns, found by header name, without regard to case, in any order; unknown columns are ignored;
  - the five status marks (⚪ 🟡 🟢 ⏸ ✖) at the start of a status cell, the rest of the cell a note;
  - sprint ids `<phase>.<n>`, task ids `T<phase>-<n>`, phase headings `### <n> — <name>`, Changelog headings
    `### <YYYY-MM-DD> — <title>`;
  - a sprint's file as its cell's link, inside the repo; in it, the front matter's `branch:`, the *Plan*'s checkboxes
    and the *Log*'s last top-level item;
  - branch names: `sprint-<id>-<slug>` (or the file's `branch:`) and `task-t<phase>-<n>-<slug>`.

  Everything else is house style. This repo's roadmap and sprint files are the example, and a test reads them (a copy
  taken at sprint 5.1's opening) with no problems.
- **Reading never gives up on a whole file.** A row that can't be read (a cell missing, no id, an unknown mark, a
  link out of the repo) becomes a problem with its file and line, shown at the top of the view, and every other row
  is still read. A missing sprint file is a problem on its row, not an error.
- **A plan comes from a plan source**, an interface of its own in main (`src/main/plans/source.ts`), apart from the
  agent adapter (ADR 0004). A source reads one version of a plan through a file reader it's given: a folder's working
  tree, or a commit. It never touches the disk or git itself, so one source serves both, and the read rules stay in
  one place (ADR 0013, amended). Canopy's format is the only source today.
- **Each repo chooses its source** in *Settings* (*Plan source*: *None*, the default, or *Canopy format* with a path,
  `docs/roadmap.md` by default), saved in `repos.json` (ADR 0008, noted; ADR 0015, noted). With *None* nothing is read,
  except the default path's headings when the repo is added or its page opens, to offer turning it on.
- **Branches overlay the default branch.** The view shows the default branch's plan, and each row an open branch
  changed, added or deleted shown as that branch has it, tagged with the branch. Rows are matched by sprint id, task
  id, phase number, Deferred item or Changelog heading. What a branch changed is measured against the plan at its merge
  base with the default branch, not the default branch today: otherwise a branch cut before a later change on the
  default branch would seem to undo it. A row two branches changed the same way is one row; changed differently, one
  row each. A row a branch made unreadable is a problem, not a deletion.
- **Open branches** are local branches not merged into the default branch (`git for-each-ref --no-merged`), plus
  each folder Canopy knows (the repo's own and its added worktrees), whatever its branch. Nothing is fetched.
- **The window never reads a plan file.** It calls `plans()`, gets parsed plans, and hears `onPlans` when one changes.
  It names a repo when it sets a source; main checks the path.

- *Noted 2026-12-09 (sprint [5.8](../sprints/phase-5/sprint-5.8-issues.md)): the issues a plan names.* With a repo's
  *Issues* setting on, *Plans* shows its open issues beside the plan, and each side links to the other. The format
  reads two more optional things, so a file that has neither reads as before and the format stays version 1:
  - a task's `Source` column, where each `#<n>` names an issue;
  - a sprint file's front matter `issues:` (`[12, 15]`, or a list below it).

  A `#<n>` in any other cell names nothing, since cells cite pull requests the same way and GitHub numbers both from
  one sequence. Reading the issues themselves is [ADR 0020](0020-reading-issues.md).
- *Noted 2026-12-10 (sprint [5.7](../sprints/phase-5/sprint-5.7-merge-order.md)): a sprint's dependencies.* A sprint file's front matter may name the sprints
  that must merge before it, `depends_on:` (`[5.4, 5.6]`, or a list below it); only whole sprint ids are kept. A file
  without it reads as before, and the format stays version 1. The batch's merge order reads it
  ([ADR 0023](0023-merge-order.md)).
- *Noted 2026-12-10 (sprint [5.13](../sprints/phase-5/sprint-5.13-plans-several.md), #53): several plans in a
  repo.* A repo may keep several roadmaps in the format. The first is read as before; each other has a **key**
  (lowercase letters and digits, starting with a letter, at most 10, unique in the repo, never `t<digits>`), set beside
  its path in *Plan source* and not written in its files, so a plan that moves to a repo of its own reads there
  unchanged as a first plan. A keyed plan's files keep bare ids, and its `depends_on:` names its own sprints only.
  Outside its files an item carries its key, `<key>-<id>` (`ops-1.2`, `ops-T1-3`): branch names
  (`sprint-ops-1.2-<slug>`, `task-ops-t1-3-<slug>`), session names, typed commands and the session API. A branch with
  a key ties to that key's plan, one without to the first. A file with one plan reads as before, and no bare branch
  name changes meaning, so the format stays version 1.

  *Considered:* `ops:1.2`, refused by git in a branch name (`git check-ref-format`); a key or a plan prefix written
  inside each file, which would rewrite every id in a plan that moves to its own repo; ids unique across a repo's
  plans, which two plans kept by different people can't promise; `depends_on` across plans, Deferred, since the
  first plan has no key to be named by.

  *Settled in the sprint:* a branch named for an item ties to its plan only, a bare item's to the first plan only, and
  a branch named for no item (`docs-fix`) shows over every plan it changes. *Plans* shows one plan at a time, a tab
  each, ids bare (a spike of four layouts). The batch reads a sprint's `depends_on` in the plan its branch ties to,
  and names what it waits on keyed. The session API's `plan` answers with one plan, the first or the one its `key`
  names, and lists every plan's file and key: one answer per plan, as one plan alone is already long. The workflow
  plugin's skills ask which plan when adding an item to a repo with several.
- *Noted 2026-12-11 (sprint [5.12](../sprints/phase-5/sprint-5.12-batch-coordination.md)): what a sprint touches.* A
  sprint file's front matter may list the files and folders (ending in `/`) the sprint changes, `touches:` (a list
  below it, or `[a, b]`), relative to the repo's folder; an absolute path, one with `..` or a glob is left out. A file
  without it reads as before, and the format stays version 1. Canopy reads it for its ownership warning
  ([ADR 0022](0022-messages-between-sessions.md), amended), and a repo's plan is now read once the repo is listed, at
  the next live check, focused or not, since the batch reads `depends_on` and `touches` from the plan kept.

- *Noted 2026-12-11 (sprint [5.15](../sprints/phase-5/sprint-5.15-deep-ids.md), #65): sprint ids with further
  levels.* A sprint id is `<phase>.<n>` and any number of further `.<n>` levels (`2.4.1`, `2.4.1.2`), for a sprint
  numbered under another. Each is a sprint of its own: its own row, status, file, branch (`sprint-2.4.1-<slug>`) and
  `depends_on`. Its phase is the first number. One pattern in `src/shared/plan.ts` reads the id everywhere: sprint
  cells, `depends_on`, branch names, keyed ids and the window's calls. Every file that read before reads the same,
  and only rows that were problems (`2.4.1 …`) now read, so the format stays version 1. *Plans* shows a deeper sprint
  under its nearest listed ancestor, the queue's order kept among top-level rows (a spike of four layouts). The
  workflow plugin's skills take a deeper id when the user gives one, and never pick one themselves.

  *Considered:* renumbering follow-ups to the next free `<phase>.<n>`, which breaks the link between a repo's
  history (branches, files, Changelog) and its plan; a separate `parent:` key in the sprint file, a second way to say
  what the id already says; a cap on depth, which would make a fourth level a problem for no reason.

- *Noted 2026-12-18 (sprint [5.27](../sprints/phase-5/sprint-5.27-record.md), #224): two optional parts Canopy
  doesn't read.* The workflow plugin's recording rules keep a `## Problems` section in the roadmap (a table of bug
  classes: `Class`, `Cause`, `Guard`, `Status`) and move Changelog entries past the newest 25 to an archive file beside
  the roadmap. An unknown section was already free and the archive is another file, so Canopy reads neither, a plan
  with or without them reads the same (a test pins it), and the format stays version 1. A task names its class in its
  `Source` cell as `class <slug>`, where only a `#<n>` names an issue. Done rows stay in the roadmap, since ids are
  counted from it and *Plans*' done toggle reads them ([follow-ups brief](../research/briefs/followups-design-brief.md),
  decision 9).

## Alternatives considered

- **A format of Canopy's own, such as YAML or JSON** — easy to parse, but people and Claude would keep two plans, or
  read one that's hard to skim. The Markdown roadmap is already what this repo reads and reviews in PRs.
- **Reading by column position** — simpler, but adding a column (this repo's `Source` and `Due`) would shift every
  row. Header names let each repo keep its own extra columns.
- **Dropping a file with any unreadable row** — simpler, but one hand-edit mistake would blank the whole view.
- **Comparing each branch with the default branch as it is now** — one read fewer, but every older branch would seem
  to undo what the default branch has done since: a task finished on `main` would show as reopened on each branch cut
  before it.
- **Listing branches by name only** (`sprint-*`, `task-*`) — fewer stray overlays, but a plan edit on any other branch
  would be missed. The view tags every branch it shows, so a stray one is visible, not misleading.
- **Asking GitHub which branches are merged** — would handle squash merges, but it's a network call the user didn't
  ask for. A squash-merged branch shows until it's deleted; squash-aware detection stays with Phase 3.

## Consequences

- Changing what `docs/plan-format.md` names is a breaking change for other repos' files: it needs a new format version
  and a reader for the old one, as data files do (ADR 0008).
- A new source (GitHub Issues, a Markdown list) is a class beside `CanopyFormatSource` and a choice in *Plan source*.
  Its reads go through the same file reader, or, for one over the network, get their own ADR.
- The view's freshness costs a few `stat`s a second per known folder, and a git read per repo on focus and every 10 s
  while focused; each commit's plan is read once and kept.
- Revisit if repos keep plans much larger than this one's (hundreds of sprint files), or if the view should write
  (*Deferred*: editing the plan from the window).

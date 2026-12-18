# Canopy's workflow plugin

A [Claude Code plugin](https://code.claude.com/docs/en/plugins) that keeps a repo's plan in
[Canopy's plan format](https://github.com/eyalalon171/canopy/blob/main/docs/plan-format.md): a roadmap with phases,
sprints and tasks, a file per sprint, and a branch per sprint or task. Canopy shows that plan in its *Plans* view.

Canopy ships the plugin inside the app. Turn it on per repo in *Settings* → the repo's page → *Workflow plugin*:
that repo's sessions then start with `--plugin-dir` pointing at it, for that session only. Nothing is written to the
repo or to your Claude Code settings. A change applies to sessions started or reopened after it.

## The skills

| Skill | What it does |
|---|---|
| `/canopy:plan-init` | Starts a plan for a repo that has none: reads what the repo has (README, docs, TODO notes, history, open issues), offers `/canopy:interview` first (recommended when the repo has little to plan from) and drafts from its brief, proposes phases and tasks, asks, and writes the roadmap after a yes. Commits nothing |
| `/canopy:task` | Adds, starts, updates, finishes or lists one-off tasks in the roadmap; `start` reads a task's row, marks it 🟡 and weighs its size; `close` finishes a task worked on its own branch |
| `/canopy:record` | Writes an event that happened outside another skill (a reply, a decision, a fault, something now owed) into the plan once: the row's state replaced, one Changelog line, a row for what is owed with its class. In a lead's batch a worker sends it to the lead instead |
| `/canopy:sprint-plan` | Plans a sprint without starting it: its file and a ⚪ roadmap row, no branch |
| `/canopy:sprint-start` | Opens a sprint, or starts a planned one: its file, its branch, its rows 🟡 |
| `/canopy:sprint-resume` | Picks up an open sprint: progress against commits and CI, and the next step |
| `/canopy:sprint-close` | Closes a sprint: plan against commits, checks, retro, its rows 🟢 |
| `/canopy:interview` | A design interview before decision-dense work, ending in a written brief |
| `/canopy:commit-message` | Drafts a commit message in the repo's format, after scanning for secrets |
| `/canopy:batch` | In Canopy, runs a batch of sprints and tasks as its lead: plans each one's boundary, starts them all with one ask, writes the batch's rows, gates the train Canopy builds once, merges it in order on one yes, and cleans up with one ask |
| `/canopy:plan-batch` | Proposes the next batch: lists every open sprint, task, deferred item and unscheduled issue, suggests a batch with why each item is in, its merge order and what's left out, as a private page when the session can publish one, and ends with the `/canopy:batch` line to type. Starts nothing |
| `/canopy:worktree` | Outside Canopy, sets up worktrees so sprints and tasks run in parallel sessions; lists or removes them |

**Type the `canopy:` prefix**, as in `/canopy:sprint-start 2.4`: it always reaches the plugin. Measured on Claude
Code 2.1.339, a bare `/sprint-start 2.4` reaches it too, but only when the repo has nothing of that name; a repo's
own command of the same name wins.

## Your repo's rules come first

The skills keep the workflow: the plan's format, sprint files, branches, worktrees and the Changelog, each event
written once by the same recording rules (a row holds where an item stands, the Changelog what happened, a bug class
that comes back gets a guard). How your repo
is tested, how its commits are written, its default branch and who may push are your repo's rules. Each skill reads
them from your `CLAUDE.md`, `AGENTS.md` or `CONTRIBUTING.md`. When a rule it needs isn't written down, it proposes
one from what's in the repo, asks once, and offers to record the answer in `CLAUDE.md`. A repo with many such rules
can keep them in a file of their own, a section per skill, linked from `CLAUDE.md`'s *Workflow* heading: each skill
then reads its section too. The details are in [`reference/conventions.md`](reference/conventions.md).

A repo with its own commands of the same names keeps them: bare `/sprint-start` runs the repo's command, and
`/canopy:sprint-start` the plugin's.

## Version

The plugin's version follows Canopy's. It is MIT-licensed, as Canopy is.

---
name: record
description: Record an event in the plan by its recording rules — a reply came, a decision was made, a fault was seen, something is now owed: the row's state replaced, one Changelog line, a row for what is owed, its class named. In a lead's batch a worker sends the change to the lead and writes nothing. Use when something happened that the plan should say and no other skill is writing it.
argument-hint: "<what happened, in a sentence, with its ids (T1-2, 2.4, ops-T1-3)>"
---

Write one event into the plan, once, by the rules in `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` → *Recording
what happened*. First read that file and follow it: the repo's own rules, where the plan is, and the format its rows
keep. A session runs this skill when something happened outside another skill (a reply to a question arrived, the
user decided something, a check failed, a fix is now owed), and other skills and a repo's own commands may run it for
the same.

The argument is the event in a sentence, with the ids it concerns: `/canopy:record a reply came to T1-2's question;
a fix for the export is now owed`. **Ask only when the event's plan or row can't be found**, or when a fault's class
is unclear (step 5).

## Steps

1. **The event.** From the sentence, take each id it names (a sprint `2.4`, a task `T1-2`, a keyed `ops-T1-3`), what
   happened to each, and what, if anything, is now owed. An event that names no id, or an id no plan has, is asked
   about: which row, or a new one.

2. **The plan and the row.** A bare id is the first plan's, a keyed one its plan's (conventions, *A repo with several
   plans*). Read each row as the default branch has it on `origin` (`git fetch`, then `git show
   origin/<default>:<roadmap>`) and on any open branch that changed it (conventions, *Reading state means reading
   every open branch*); the branch's row wins. A sprint's row reads with its file. A row that is done or dropped
   and the event reopens it is asked about before it changes.

3. **Where it's written.** As `/canopy:task` → *Which branch* says: the default branch, or the open branch the work
   is on when the row is that branch's own. **In a lead's batch** (`/canopy:batch`: this session's start prompt said
   so, or Canopy's `batch` tool shows its branch `batched`), a worker writes nothing: it builds the change below and
   sends it to the lead with `message` (`mcp__canopy__message`, loaded with `ToolSearch` if it's deferred), in at most
   five lines: each row's id and new cells, the Changelog line, and any new row with no id, which the lead numbers.
   The lead, who keeps the roadmap in a batch, writes it on its own branch.

4. **The change**, by the recording rules:
   - **Each row's state cells are replaced**, never appended to: the status (its mark, and a note only when it says
     something the mark doesn't) and the next step, together about 300 characters, saying where the item stands now.
     A follow-up the event closes starts with its outcome word: `fixed`, `no change`, `not reproduced` or `duplicate
     of <id>`.
   - **One Changelog line** for the event, under today's entry of its plan: the entry at the top when it is today's,
     whatever its title, else a new `### <today> — <title>` entry above it, titled with the event's ids. The line says what happened, not where
     things stand (the row says that).
   - **What is now owed** becomes a row through `/canopy:task add`: its evidence (what was seen and where), its class
     or `no class`, and `⚪ unconfirmed` while it rests on one sighting. One that only waits on a condition goes to
     `## Deferred` with its trigger instead.

5. **A fault names its class.** When the event is a fault (a failure, a wrong result, a bug seen), find its class in
   `## Problems` by its cause, and an earlier follow-up it repeats. A class found → `class <slug>` in the new row's
   `Source`, and, when this is the class's second row and it has no guard, a guard row beside it (conventions,
   *Bug classes*). A repeat of a follow-up with `no class` → a new class: its row in `## Problems`, both follow-ups
   naming it, and its guard row. Unclear → ask, with `AskUserQuestion`: the likely class first, `no class`, or a new
   class with the slug you propose. A repo with no `## Problems` section gets one, after asking, when its first class
   is written.

6. **Show it.** `git diff` of the roadmap (or, in a lead's batch, the message as sent), and say what changed: each
   row, the line, any new row or class. Nothing else in the plan changes: a cell this event doesn't concern stays as
   it is. Commit only when the repo's rules or the user say so, with the repo's prefix for plan changes (by default
   `roadmap:`).

## Rules

- **One event, one line.** An event already in the Changelog, or already the state its row says, is not written
  again: say where it is.
- No personal data in a row or line when the repo is public.

Arguments: $ARGUMENTS

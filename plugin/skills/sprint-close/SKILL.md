---
name: sprint-close
description: Close a sprint — bring the default branch in, check the Plan against commits, run the repo's check and CI, walk manual checks, decision-record and drift checks, a short retro, fill Close, apply Deviations to the roadmap and its Changelog (Canopy's plan format). Merges only when asked.
argument-hint: "[<id> | name]"
disable-model-invocation: true
---

Close a sprint. First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` and follow it; every row and Changelog
line this close writes or sends follows its *Recording what happened*. Resolve the sprint the way
`/canopy:sprint-resume` does (id or name, across open branches; nothing given → list and ask; a keyed id such as
`ops-1.2` is a sprint of that plan, and every roadmap step below edits that plan's roadmap) and get onto its branch
the same way (clean tree; if it's checked out in another worktree, close it there). If Close is already filled, ask
whether to overwrite or stop.

**Every question goes through `AskUserQuestion`**: up to 4 per call, 2–4 options each, recommended option first,
`multiSelect` where several answers can be true. Offer your own candidates (surprises, durable lessons) as options.

**A sprint in a lead's batch** (`/canopy:batch`; its start prompt said so, or Canopy's `batch` tool shows its branch
`batched`) closes the same, with these differences, as `/canopy:task` → *In a lead's batch* says for a task:

- **Step 2 is skipped**: the default branch comes in only when Canopy tells the session to (a conflict in the train).
- **Step 4 runs the repo's check narrowed to its changed files and the end-to-end tests its boundary names** (copied
  into *Parallel work*), as conventions' *A worker's close in a batch* says, and no gate: the train's gate runs once,
  for the whole batch. The whole suite only when the boundary says so (a change on a path every session takes, one
  worker at a time); otherwise never.
- **In a chain** (its boundary names the branch before it, each adding to the end of one shared file), it merges in
  that branch's pushed head, keeping both sides, before its own *ready*, once that branch's session says it's pushed;
  and it tells the branch after it the same way.
- **It commits, pushes its own branch and opens its draft PR with no ask**: the user's *Confirm* at the batch's start
  covers them. Merging, deleting a branch and removing a worktree still wait for the user, and a real choice is still
  asked.
- **The sprint file is still its own**, Close included (steps 3 and 5 to 9, 12 and 13). **Steps 10 and 11 are the
  lead's**: no roadmap row and no Changelog on this branch.
- **Step 5 walks only the checks that need the sprint open and its branch** (the repo's rules may name them); one
  that needs the batch merged, or a build of the default branch, goes to the lead for the batch's manual-check row,
  and the Close says so.
- **Step 14 becomes:** commit, push, open the draft PR (a close that adds only documentation after the passed check
  runs the format check alone first: conventions, *A worker's close in a batch*), then report it ready with Canopy's `gate` tool (`kind:
  check`, `result: passed`, `commit` the pushed head; without that report the branch is never ready, and the train
  never builds), and send the lead one message: a Changelog line, the rows it should add or change (the sprint's 🟢,
  its Deviations, and its follow-ups as rows with no ids, which the lead numbers, each with what was seen and where,
  its class or `no class`, and whether it is unconfirmed) and the manual check, if one waits until the batch has
  merged, as long as they need: the five-line cap on messages between sessions doesn't cover this one. The lead gates the train and asks the user for the merge.

## Steps

1. **Stacked sprints first.** If `base` is another sprint's branch: has that sprint merged? If not, stop — it merges
   first. Once it has, treat the default branch as the base (`base: <default>` in the Close).

2. **Bring the default branch in if it moved.** `git fetch`; if `git log --oneline HEAD..origin/<default>` is
   non-empty, ask: **merge it in (Recommended — no history rewrite)** or **rebase onto it** (only if the branch isn't
   shared; a pushed branch then needs a force-push, which the user approves). Do it before the steps below.
   **Trial the merge first** (`git merge-tree --write-tree HEAD origin/<default>`, which writes nothing; uncommitted
   work as a throwaway commit object from a temporary index), so the ask names every conflicting file and how each
   resolves. **Fetch again right before the merge itself**: when `origin/<default>` moved since the trial, trial it
   again, and go ahead only with the conflicts that were named.
   Conflicts are expected in the roadmap (Changelog, shared tables) and the repo's instruction files: keep both sides
   and show each resolution. A conflict in a lockfile is resolved by running the install again. A conflict in code
   means two pieces of work crossed a boundary — stop and surface it.

3. **Plan vs commits.** `git log <default>..HEAD --oneline`. Checked items with no commit; commits that map to no
   item (propose adding them). For each unchecked item ask: done but not ticked, deferred, or dropped? A deferred
   item becomes a roadmap task in its phase, a new sprint seed, or an issue — **nothing is silently dropped.** One
   that only waits on a condition becomes a `## Deferred` row with that trigger.
   **A ticked Testing item names a test for each of its clauses:** read it clause by clause and find each one's
   test; a clause with none gets one now, or is asked about.

4. **Automated tests, then the gate, before the close.** Run the repo's check and anything specific the sprint's
   Testing section lists; report per item. Any failure → ask: fix now, defer (documented), or known-broken. Then gate
   the work itself, so the close never records a gate that hasn't passed:
   - **Commit the work and open the draft PR.** Asking for the close is the user's ask to commit the sprint's work,
     push it and open the PR, as for a task's `close`; never to merge. Logical commits (`/canopy:commit-message`),
     push, then `gh pr create --draft` (title in the repo's commit format, body linking the sprint file and closing its
     `issues`), or the PR it already has.
   - **Check that it merges cleanly** (`gh pr view <n> --json mergeable`, until it isn't `UNKNOWN`): a PR with a
     conflict may start no CI, and nothing says so. A conflict → step 2 first.
   - **Run the repo's gate on the pushed head:** a local run that posts a status to that commit when the repo's
     instructions name one, otherwise its CI (a run on demand, or the runs a push starts). Only when the repo's CI runs
     on nothing but a PR marked ready, mark it ready now and gate on that. **Watch every run, job by job**, with the
     Monitor tool where the session has it (otherwise a poll in the foreground): `gh run list --commit <sha>` and each
     run's jobs every ~45 s, each job reported the moment it ends, success or failure, until every run has completed.
     Report a failure at once, with its log (`gh api repos/<owner>/<repo>/actions/jobs/<id>/logs`; `gh run view
     --log-failed` waits for the whole run). Green means every job of every run on that commit. A job still queued
     after ~10 min is reported, not waited on in silence. A failure → fix, push, run the gate again.
   - **In Canopy, report the gate with its `gate` tool** (`mcp__canopy__gate`, loaded with `ToolSearch` if it's
     deferred: `running` when it starts, then `result` passed or failed, `commit` the head it ran on); nothing else
     reports it.

5. **Manual verification:** prepare, walk, then verify each item. First set up what it needs (a throwaway folder or
   repo, its data, the build to run). Then give the user numbered steps, each saying what to do and what should
   happen. Once they've run them, check each step against what it left behind (files, git state, logs, the sessions'
   transcripts) and report pass or fail per step, before asking for their notes. Don't close on a "no" or "skipped"
   unless they explicitly defer it.
   - **The steps name every setting the check needs**, at the step that needs it (where, and to what), and the
     prompts the user will meet on the way.
   - **A step that has a session or tool run something is trialled before the steps go out**, and one that needs a
     state already waiting says so and how to get it back.
   - **No step needs close timing from the user**: one that must act within seconds of another is run by Claude and
     marked so. **A step that changes what later steps rely on comes last in its part.**
   - **A step's result is read only from what it left behind after it ran**, never from a mark made before it.
   - **When the session can publish a private page** (an artifact), the steps go on one, each with *Pass*, *Fail*,
     *Skip*, a note and room for screenshots, kept in the page's own storage, and Claude reads the results there. A
     page shared with another account gives it edit rights, or its marks aren't saved. The page stays out of the
     repo.
   - **A watched walk**, when the session can also read what the app leaves behind as it runs: the user does the steps
     and confirms looks, and Claude watches, marks and stops. Without such reads, the steps above are checked after
     the walk.
     - **Before it, only the new or risky steps are trialled** (this narrows the trial above), in a hidden copy of the
       build with the real tools. A step carried over unchanged from a walk that passed isn't trialled again, even one
       that has a session run something: the walk it passed in was its trial.
     - **Each step carries its check**: what in the app's events or files passes it, what fails it, and whether it is
       a *look*, which needs the user's eyes.
     - **Claude launches the app shown, for the user's own mouse and keys, and only reads it**: the window's text and
       screenshots, never a click, a key or a script of its own in it. It is the one launch of the app that is shown.
       A step that needs close timing is still Claude's, run outside that window (by a tool, or in a hidden copy).
     - **The step is found from what happens**, not from the user's reports: a watcher prints each event, and each
       event is matched to the next open step. When one event could close two steps, the next open one takes it; when
       that's unclear, Claude asks in the chat. A watcher run under a time limit is started again at each expiry, from
       the time of its last line, so a long walk misses nothing.
     - **Claude marks each step *Pass* or *Fail* on the page**, with its evidence, from what the step left behind: the
       app's logs and files, the sessions' transcripts, git. **A look** gets Claude's screenshot, kept with the page,
       and what Claude sees in it, marked *looks right, confirm?*; the user presses *Pass* or *Fail*. The user may
       change any mark, from what they saw the step leave, and the user's mark wins.
     - **A failure stops the walk three ways**: a red banner at the top of the page naming the step and what failed,
       with the steps after it greyed; a desktop notification; and a chat message with the evidence. Claude says what
       caused it (the app, the step's text, or its timing) and offers *retry*, *skip with a follow-up row* or *end
       the walk*. Nothing goes on until the user picks, and only the user's choice clears the banner. A skip picked
       there is the explicit deferral this step asks for, and its follow-up goes with the close's (step 3).
     - **A step's own text may be fixed mid-walk**: Claude first reads every record of the page's storage (marks,
       notes, screenshots), republishes the steps alone, checks that every record read before is still there, and
       tells the user what changed.

6. **Log check.** Every problem raised in the Log is resolved or explicitly deferred. Flag silent drops.

7. **Drift checks.**
   - **Decision records** (when the repo keeps them): did the sprint make a hard-to-reverse decision without one, or
     change something one describes? List each; write or amend it now if the user agrees, following the repo's own
     process.
   - **Docs:** the README, contributing guide and the repo's instruction files still describe reality? List the
     sections the diff touches conceptually and fix what's stale.
   - **Brief:** did the sprint change a decision in a brief? Amend the brief with a dated note rather than let it
     drift.
   - **Skills and agent instructions:** when the sprint changed a skill or other text an agent follows, a fresh
     session started with the branch's copy reads them and answers one check per change, quoting the line that says
     it, and flags anything one skill says against another. Fix each finding, or defer it as a row. In Claude Code
     that is `claude -p` from the branch's folder, with the branch's plugin or skills folder passed in, a small
     model, read-only tools (`--allowedTools Read,Grep,Glob`), no input (`< /dev/null`), and none of Canopy's own
     environment variables (the session's socket and secret are not the child's); list the keys of Claude Code's
     global config (`~/.claude.json`) before and after, to show it wrote nothing there.
   - **Content scan:** scan everything this sprint adds — `git diff <default>...HEAD` plus uncommitted changes — for
     secrets and personal data (the full list is in the `commit-message` skill → *Rules*), and for code copied from
     projects whose licence forbids it. A per-commit scan misses what was committed without it; this one doesn't.
     Report each hit with file and line, and fix it before the close is committed. Scrubbing something already
     pushed means rewriting history: say so, and the user decides.

8. **Retro — one batched question:** what surprised us vs the plan; what to do differently; any judgment call that
   should become durable (a decision record, a line in the repo's instructions, a change to how it works). Each
   durable item names its destination; the user decides whether to apply it now.

9. **Fill Close:**
   - **Outcome:** what exists now, with a pointer (PR, files).
   - **Tests:** pass/fail summary, and step 4's gate: each status or run, with its time.
   - **Manual verification:** confirmed or deferred items.
   - **Decisions recorded:** the records written or amended, or "none".
   - **Retro:** step 8. **Deferred:** each item and where it went (step 3).
   - **Deviations:** a YAML list of roadmap changes this close drives — `action` (`add` · `reshape` · `split` ·
     `drop` · `reorder` · `none`) / `target` / `change` / `rationale`. Nothing to change → a single `action: none`.
   - **Next hint:** optional one line, a change against the roadmap.

10. **Apply to the roadmap:** this sprint's rows → 🟢 (sprints table and Execution queue), each state cell replaced
    with one line (its outcome and PR), never appended to; each Deviation; the step-3 rows, a follow-up among them
    with what was seen and where, its class or `no class`, `⚪ unconfirmed` on one sighting, and a guard row beside
    a class's second (conventions, *Bug classes*); any task that pointed here (`🟡 → sprint <id>`) → 🟢, a
    follow-up's outcome word first; the phase → 🟢 if all its sprints are. Re-read the rows
    you touched: they must stay readable in Canopy's format.

11. **Changelog**, under the day's entry (conventions, *Recording what happened*): the top entry of `## Changelog`
    when it is today's, else a new one above it, `### <today> — sprint <id> close`:
    ```markdown
    - sprint <id> close, <action>: <one-line summary>
    ```
    One bullet per Deviation; `action: none` renders as `- sprint <id> close: no downstream changes`.

12. **Front matter:** `status: closed`, `closed: <today>`.

13. **Show the diff** (sprint file, roadmap, any decision record or doc edits) with the Deviations and Changelog side
    by side, then commit it (by default the prefix `sprint <id> close:`): the close is part of the user's ask.

14. **Ready, then merge only when asked.** Push the close. It is the plan only: where the repo lets such a push
    through on its check alone, run the check and report it with `gate` and `kind: check` on the new head; otherwise
    run the gate again (step 4). Then mark the PR ready (`gh pr ready`), if it isn't yet. Any later push needs the gate
    again before the merge, unless the repo lets it through on its check alone. **Before asking for the merge, read
    Canopy's `batch`** (in Canopy): say the branch is clear, or what it waits on. The user merges it, or asks Claude to,
    in the repo's merge style (by default a merge commit for a sprint PR). Name any open sprint stacked on this one:
    after the merge it should bring the default branch in. **Straight after the merge** (or once the user says they
    merged), `git fetch origin`: Canopy sees the merge from the fetched `origin` and tells the other branches. After
    the merge, if the sprint has a worktree, offer `/canopy:worktree remove <id>`; deleting the branch is asked, not
    assumed.

Never merge without the user asking.

Arguments: $ARGUMENTS

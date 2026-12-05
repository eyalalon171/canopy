---
sprint: "1.5"
phase: 1
title: Sessions come back after a restart
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-05
opened: 2026-12-05
closed: 2026-12-05
branch: sprint-1.5-resume
base: main
depends_on: ["1.4"]
touches:
  - src/main/
  - src/preload/
  - src/shared/
  - src/renderer/
  - e2e/
  - docs/adr/
issues: []
---

# Sprint 1.5 — Sessions come back after a restart

- **Phase:** 1 — Radar
- **Artifact:** Canopy remembers each session that has a conversation: its repo, folder, label and branch. After a
  quit or a crash, those sessions are back in the list under their repos. A bar offers to reopen the ones that were
  still running when Canopy closed, and any ended session can be reopened from its row. Reopening runs
  `claude --resume <id>` in the session's own folder (the repo's folder or a worktree).
- **Goal:** quitting or crashing Canopy loses at most the turn in progress, never the list of sessions or their
  conversations.
- **Seed:** brief decision 14; roadmap rows 1.5; sprint 1.4 Close → Next hint (save each session's repo and folder,
  cope with a worktree that's gone); ADR 0008 (data on disk); maintainer's choices 2026-12-05 (Log).

## Plan

- [x] **P1 Trial first** (CLAUDE.md: a new signal gets a one-session trial). Run the real `claude` 2.1.337 with
  Canopy's hooks:
  - a session with one prompt;
  - quit it, then run `claude --resume <id>` in the same folder;
  - write down the hook sequence and the `session_id` it reports, and what the session registry shows;
  - do the same for an id with no conversation, and for a folder other than the original.

  `claude --help` says `--resume` keeps the original id unless `--fork-session` is passed. The trial confirms that
  hooks and the registry keep that id, so the session's row and light carry on. The findings go in the Log and in
  the fake `claude`'s comments. If the id changes, stop and re-plan P3. *Done 2026-12-05: the id survives (Log).*
- [x] **P2 What's saved.** A new `sessions.json` (ADR 0008 rules: `version`, atomic write, 0600, a corrupt file set
  aside, a newer version left alone).
  - **Each session gets an entry** once its first prompt arrives. A session with no prompt is never saved: it has
    nothing to resume.
  - **The entry holds** its Claude id, agent, repo, folder, label (the first prompt), branch, and when its light last
    changed. It also records whether the session was **running** or **ended**.
  - **Writes:** the entry is written when the session gets its first prompt, changes branch, or ends. A crash
    therefore loses nothing but the current turn.
  - **Quitting** with sessions running saves them as *running* before it ends them, so the end that quitting causes
    doesn't mark them *ended*.
  - **Ended sessions are kept too**, exited or stopped. Their rows stay until the user removes them.
- [x] **P3 Rows come back.**
  - **On launch**, every saved session is a row under its repo, in its saved order. It shows its label, branch,
    folder and age as in 1.4, and a *closed* light, which is new: a grey ring, distinct from *exited*'s.
  - **Running at close:** if any saved session was *running* when Canopy closed, a bar at the top says "N sessions
    were open when Canopy closed" and offers **Reopen all** and **Dismiss**. Dismiss hides the bar and keeps the rows.
  - **Removing a repo** from the list forgets its saved sessions, and is refused while one of them runs (as in 1.4).
- [x] **P4 Reopen.**
  - **The button:** every closed or exited row has **Reopen** beside Remove. A row from this run that exited or
    was stopped gets it too.
  - **What it runs:** `claude --resume <id>` with Canopy's hooks, in the session's saved folder. The row keeps its
    number and label, and its light follows the session again.
  - **The adapter:** `launch` gains a resume option behind the adapter (ADR 0004). Nothing in `sessions.ts` names
    Claude.
  - **Checks in main** (ADR 0007): main reopens only a saved id that isn't running, in its saved folder, whose repo
    is listed and whose folder is the repo's own or one of its worktrees (`sessionFolder`).
  - **Not open elsewhere:** the trial showed a second `claude --resume <id>` runs beside the first without a
    warning, and both send hooks under one id. So before reopening, main looks in Claude Code's registry for an
    entry of a live process whose `sessionId` matches. If it finds one, Reopen is refused with "<label> is open in
    another terminal". Only `sessionId` is read, plus whether the pid is alive (ADR 0003's fields).
  - **When resume fails** (for example, the user deleted Claude's history): Claude's own message stays in the
    terminal and the row shows *exited* with its code. Nothing is retried.
- [x] **P5 A folder that's gone.**
  - **Folder gone:** a saved session whose folder no longer exists, such as a worktree removed by hand, shows
    "folder gone" and offers only **Remove**. Reopen All skips it and says how many it skipped. Resuming by id
    works from another folder (P1), but the conversation is about the worktree's files and branch. Picking it up
    elsewhere could land edits where another session works (maintainer, 2026-12-05).
  - **Repo gone:** a repo whose folder is gone (1.2's *missing*) shows its sessions the same way.
- [x] **P6 Quitting says so.** The quit question, asked while sessions run, says they can be reopened next time.
- [x] **P7 ADR 0010 — reopening sessions:**
  - what's saved and when;
  - that Canopy relies on `--resume` keeping the id (from P1);
  - why sessions with no prompt aren't saved;
  - why there is no automatic reopen;
  - why a gone folder isn't reopened elsewhere;
  - the registry check for a session open elsewhere.

  It amends ADR 0003's list of Claude Code flags Canopy depends on, adding `--resume`.
- [x] **P8 End-to-end.**
  - The fake `claude` handles `--resume <id>`, replaying P1's measured sequence.
  - The end-to-end test:
    1. starts two sessions, one in a worktree, and sends a prompt to each;
    2. quits and launches again;
    3. sees both rows and the bar, then uses Reopen all;
    4. sees each terminal's working folder and the lights come back;
    5. removes the worktree folder, restarts, and sees "folder gone".
  - A session with no prompt is absent after the restart.

## Testing

### Automated tests
- [ ] `pnpm ci:local` passes before the PR is marked ready; CI passes on the sprint PR.
- [x] Session store unit tests:
  - a round trip;
  - a missing file;
  - a corrupt file set aside;
  - a newer version left alone;
  - no write without a prompt;
  - quitting keeps sessions *running*.
- [x] Model tests:
  - saved rows load with the *closed* light;
  - Reopen keeps the number and label;
  - a row whose folder is gone can't reopen;
  - the bar's count, and Dismiss.
- [x] Main's reopen check refuses: an unknown id, a running id, an id open in another process (a registry entry
  with a live pid), an unlisted repo, and a folder that isn't the repo's or one of its worktrees.
- [x] The end-to-end test in P8.

### Manual verification
- [x] Start two sessions on one repo, one in a worktree, with a prompt each. Quit Canopy and open it again: both
  rows are back with their labels and the bar. Reopen all: each terminal shows the conversation so far, in its own
  folder, and the lights work.
- [x] Force-quit Canopy (Activity Monitor) while a session is working, then open it again. The session is back and
  can be reopened; only the interrupted turn is lost.
- [x] Stop a session, then press Reopen on its row: the conversation continues.
- [x] Remove a worktree folder by hand while Canopy is closed, then open Canopy: its session says "folder gone" and
  can only be removed.

## Log

- 2026-12-05 — planned; seed: brief decision 14, roadmap 1.5 rows, sprint 1.4 Next hint. Maintainer's choices:
  - saved sessions come back as rows, with a "Reopen all / Dismiss" bar (not an automatic reopen or a dialog);
  - ended sessions are kept as well as running ones;
  - a session with no prompt isn't saved;
  - a folder that's gone shows "folder gone" with Remove only (no recreating the worktree).
- 2026-12-05 — opened (planned 2026-12-05); moved ahead of 1.3 (maintainer).
- 2026-12-05 — **P1 trial**, real `claude` 2.1.337 (Haiku), Canopy's hook settings, one throwaway folder:
  - **The id survives.** `claude --resume <id>` sends `SessionStart` with `source: "resume"` and the original
    `session_id`; every later hook and the registry's `sessionId` carry the same id. The screen shows the conversation
    so far. So a reopened session's hooks match its row with no change to the rule (P3 stands).
  - **A killed session** (SIGKILL after a finished turn, as in a crash) resumes with that turn; it sends no
    `SessionEnd`.
  - **No conversation** (an unknown id, or a session that never had a prompt): `claude` prints "No conversation found
    with session ID: <id>", sends only `SessionEnd`, and exits with code 1 within a second. P2's "no prompt, not
    saved" stands, and P4's failure path is just this message and exit.
  - **Another folder:** resuming by id from a different folder *works* — the conversation opens with the new folder
    as its working folder (after that folder's trust prompt). Brief decision 5's note that the history is keyed by
    folder is about the `--resume` picker's list, not resuming by id.
  - **Twice at once:** a second `claude --resume <id>` while the first still runs starts without a warning, with the
    same `session_id` in its hooks and the same `sessionId` in its own registry entry: two processes writing one
    conversation, and their hooks indistinguishable by id.
- 2026-12-05 — decided after the trial (maintainer):
  - **The open questions are settled.** Reopen does not check that the conversation exists: `claude`'s own "No
    conversation found" message and exit code 1 say it, and nothing under `~/.claude/projects/` is read.
  - **Open in another process:** Reopen refuses when the registry has a live process with that `sessionId` (P4).
  - **A gone folder stays Remove only**, even though resuming from another folder works (P5).
- 2026-12-05 — **P2 done.**
  - **The store:** `src/main/session-store.ts` writes `sessions.json` (version 1). The ADR 0008 file rules (atomic
    write, set aside, newer left alone) moved out of `repo-store.ts` into `json-file.ts`, so both stores share them.
    `labelFromPrompt` moved to `src/shared/label.ts`, so main saves the label the window shows.
  - **Main reports each event:** start, prompt, turn end, exit, repo removed, quit. The store decides what's saved.
    It's loaded before the window opens, so no save can overwrite what's on disk.
  - **One change from the plan:** a session is written at every turn's end, not only when its branch changes. That
    keeps its age right after a crash.
  - **Tests:** 12 unit tests, and the end-to-end test now reads `sessions.json` after quitting. The stopped session
    is saved as ended and the working one as open.
- 2026-12-05 — **P3 done.**
  - **Main:** `listSessions` gives the window the saved sessions that aren't running. `forgetSession` (refused while
    running) and `dismissReopen` back the row's Remove and the bar's Dismiss.
  - **The window:** saved sessions load as *closed* rows (a ring around a dot), numbered per repo after the rows
    already there. They keep their saved age, take no folder, and mount no terminal. `isRunning` replaces the
    `exit === undefined` checks, so closed rows never count as running.
  - **What Remove does:** removing any ended or closed row now forgets its saved session. Before, it only left the
    window.
  - **Looked at in the built app:** screenshots of three saved rows, the bar, a closed row selected, and after
    Dismiss. Three fixes came from them:
    - the empty pane said "Add a repository" while rows were listed;
    - "not running" showed in the red of an exit error;
    - a dismissed row said it "ended in an earlier run" when it hadn't. It now says "This session isn't running."
  - **Tests:** 5 model tests and a store test. The end-to-end test now relaunches twice: the closed row and the bar,
    Dismiss surviving a restart, and Remove emptying `sessions.json`.
- 2026-12-05 — **P4 done.**
  - **The adapter:** `launch` takes `{ resume }` (Claude: `--resume <id>` in place of `--session-id <id>`). A new
    `openElsewhere(id)` asks whether another process runs the conversation. For Claude it looks for a `<pid>.json`
    registry entry with that `sessionId` whose pid is alive; it reads nothing else, never the `.key` files.
    `Sessions.start` takes a `resumeId`.
  - **Main:** `src/main/reopen.ts` runs the checks before a reopen, in this order: saved, not running, same agent,
    its own folder (`sessionFolder`), not open elsewhere. It's tested against real git.
  - **The window:**
    - Reopen gives the row a new key, so it gets a fresh terminal. The row keeps its number, label and open-at-close
      flag, so a refused reopen goes back to a closed row that's still offered.
    - Reopen shows on any closed or ended row that had a prompt, and in a closed row's pane. The bar has Reopen all.
  - **The fake `claude` resumes:** it replays the trial's behaviour. A conversation exists after a prompt;
    `--resume` sends `SessionStart` with source `resume`; an unknown id prints "No conversation found…" and exits 1.
  - **A new end-to-end test:**
    - Reopen is refused while a fake `claude --resume` runs outside Canopy.
    - Once it's closed, the session resumes under its id and its lights work.
    - Stop, then Reopen from the row, works.
    - With the conversation deleted, the row shows "exited with code 1".
  - **Looked at in the built app:** two buttons on ended rows cut every label short, because hidden buttons still
    took space. Remove is now a compact × (named "Remove" for screen readers), and row buttons are taken out of the
    layout until the row is hovered or selected.
- 2026-12-05 — **P5 and P6 done.**
  - **Main:** `savedForWindow` marks a saved session `gone` when its folder, or its repo's folder, no longer exists.
  - **The window:**
    - A gone row says "folder gone" first in its detail line, where a narrow row doesn't cut it off. Its header says
      "folder gone" too, and its pane explains why it can't be reopened. It offers only Remove.
    - Reopen all reopens only the others. The bar says how many can't be reopened ("1 can't be reopened: its folder
      is gone") and shows only Dismiss when none can be.
  - **P6:** the quit question now says "You can reopen it (them) the next time you open Canopy." The Stop dialog's
    text is unchanged: a session with no prompt can't be reopened.
  - **Looked at in the built app:** a saved worktree session with its folder removed. "folder gone" was cut off at
    the end of the row, so it moved to the front; the header now says it; the pane's two lines were spaced too far
    apart.
- 2026-12-05 — **P7 drafted:** ADR 0010 (Proposed), "Reopening sessions after a restart". ADR 0003 is amended: the
  `--resume` flag, and the registry read to find a conversation open in another process (`sessionId` only). ADR
  0004 already gives the adapter "how to resume", so it's unchanged. Accepted by the maintainer.
- 2026-12-05 — **P8 done.** A new end-to-end test, "restart":
  - two sessions with a prompt (the repo's folder and a new worktree) and one without;
  - quit and relaunch: two closed rows in start order, and the bar;
  - Reopen all: each shows its earlier prompt, its terminal's `where` gives its own folder, and its light works;
  - quit while one works (the question is answered);
  - the worktree's folder removed by hand, then relaunch: "folder gone", no Reopen, the bar says 1 can't be
    reopened, Reopen all reopens only the other, Remove leaves one entry in `sessions.json`.

  With P2–P4's checks, the end-to-end suite has 5 tests. `pnpm ci:local` passes, and the suite passed three runs in
  a row. The first run failed on the test's own mistake: it typed into a row it hadn't selected.
- 2026-12-05 — The maintainer ran the four manual checks with the real `claude`, and all passed.
- 2026-12-05 — **After the close, before CI: sessions no longer link to a VS Code window.**
  - **The report:** the maintainer saw a Canopy session show "In Untitled-2", a file open in one of their VS
    Code windows.
  - **The cause:** Canopy, started from a VS Code terminal, passed `TERM_PROGRAM=vscode` on to `claude`. Claude then
    believes it runs in VS Code's terminal and auto-connects to the VS Code window with that folder open (read from
    2.1.337: the auto-connect rule checks `CLAUDE_CODE_AUTO_CONNECT_IDE`, the `autoConnectIde` setting, the terminal
    and `CLAUDE_CODE_SSE_PORT`).
  - **Trial** (`/status`, no prompt) in a folder VS Code had open: with Canopy's environment as it was, "✘ Not
    connected to Visual Studio Code" (it tried). Without VS Code's terminal variables, or with
    `CLAUDE_CODE_AUTO_CONNECT_IDE=false`, it didn't try.
  - **The fix (maintainer: both):** `claudeEnv` drops `TERM_PROGRAM`, `TERM_PROGRAM_VERSION` and `VSCODE_*`, and sets
    `CLAUDE_CODE_AUTO_CONNECT_IDE=false`. `/ide` in a session still connects on purpose. A unit test covers it, and
    `pnpm ci:local` passes.

## Close

- **Outcome:** Canopy remembers each session that had a prompt in `sessions.json` (repo, folder, label, branch,
  open or ended). After a quit or crash those sessions are back as *closed* rows, with a bar offering Reopen all and
  Dismiss. Any closed or ended row can be reopened: `claude --resume <id>` runs in its own folder, a worktree
  included, under the same id, so its light works. Main refuses a session that runs already, here or in another
  terminal (Claude's registry, `sessionId` only), or isn't in its own folder. A folder that's gone shows "folder
  gone" and offers only Remove. [PR #6](https://github.com/eyalalon171/canopy/pull/6); code in
  `src/main/{session-store,json-file,reopen}.ts`, the adapter's `resume` and `openElsewhere`, and the window's closed
  rows. Also, after the close: sessions no longer link themselves to a VS Code window (Log).
- **Tests:**
  - `pnpm ci:local` passes: 182 unit tests and 5 end-to-end tests, the new "reopen" and "restart" among them. The
    end-to-end suite passed three runs in a row.
  - CI runs once, when the PR is marked ready after this close.
- **Manual verification:** all four confirmed by the maintainer with the real `claude` (2026-12-05).
- **ADRs written:** 0010 (reopening sessions, Accepted). 0003 amended (`--resume`; the registry's `sessionId` read
  to find a conversation open elsewhere).
- **Retro:**
  - **Surprises:**
    - `--resume` by id works from any folder. A choice in the plan had been asked on the opposite belief; the
      choice stayed and only its reason changed.
    - A second `--resume` of a running session starts silently, under the same id. That added P4's registry check.
  - **To do differently:**
    - Trial an external tool's behaviour while planning, when the plan's choices rest on it.
    - Keep the PR a draft through the close, so CI runs once.
  - **Made durable:**
    - `CLAUDE.md` (trial while planning; draft until the close) and the commands: `/sprint-plan` step 5,
      `/sprint-close` steps 4 and 14.
    - Roadmap task T1-7: the resume trial in the E1 harness.
- **Deferred:**
  - **Resume regression check:** T1-7, see Deviations.
  - **Not tracked (cosmetic):** a refused reopen resets that row's age to "now".
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 1 Tasks
    change: T1-7 — add the --resume trial (id kept, unknown id exits 1, a second resume runs silently) to `pnpm e1`
    rationale: Canopy now depends on --resume keeping the id (ADR 0010); re-check it after Claude Code upgrades, like the state rule
  ```
- **Next hint:** 1.3 notify is the last Phase 1 sprint. A reopened session's *needs you* should notify like any other;
  closed rows never do.

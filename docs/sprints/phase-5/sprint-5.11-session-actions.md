---
sprint: "5.11"
phase: 5
title: Sessions ask Canopy to act, confirmed in the window
status: closed
planned: 2026-12-10
opened: 2026-12-10
closed: 2026-12-10
branch: sprint-5.11-session-actions
base: main
depends_on: []
touches:
  - src/main/asks/
  - src/main/api/tools.ts
  - src/main/api/session-api.ts
  - src/main/api/protocol.ts
  - src/main/agents/claude/commands.ts
  - src/main/agents/claude/hooks.ts
  - src/main/issues/cli.ts
  - src/main/messages/
  - src/main/sessions.ts
  - src/main/session-store.ts
  - src/main/worktrees.ts
  - src/main/repos.ts
  - src/main/plans/start.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/
  - e2e/fake-agent/claude
  - e2e/session-actions.spec.ts
  - docs/adr/
  - docs/research/briefs/sessions-design-brief.md
  - docs/research/briefs/plans-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 5.11 — Sessions ask Canopy to act, confirmed in the window

- **Phase:** 5 — Plans
- **Artifact:** a session can ask Canopy to start a session, remove a merged worktree or end a session, and each ask
  waits in the window until the maintainer confirms it; it can also show the maintainer a file, a diff or a plan row,
  and rename itself. (Names in worktrees, labels from the user's prompt and a session in each added worktree went to
  sprint [5.14](sprint-5.14-session-names.md) at planning.)
- **Goal:** sessions stop asking the maintainer to do by hand what Canopy can do on one confirm.
- **Seed:** sprint [5.7](sprint-5.7-merge-order.md)'s *Decisions at planning* (the sessions brief's step 5.7 split in
  three); the [plans brief](../../research/briefs/plans-design-brief.md)'s decision 12; the
  [sessions brief](../../research/briefs/sessions-design-brief.md)'s decision 13; the
  [Fly brief](../../research/briefs/fly-design-brief.md)'s decision 9; the maintainer's points of 2026-12-10
  (below).

### Decisions at planning (maintainer, 2026-12-10)

- **Split at planning** (maintainer, 2026-12-10): names in worktrees, labels from the user's own prompt and a session
  in each added worktree (this file's P1, P7, P8 and P9 as first planned) are sprint
  [5.14](sprint-5.14-session-names.md), run beside this one and merged after it.
- **`remove_worktree` covers the safe case only:** nothing uncommitted, the branch merged, no files only that
  worktree has beyond rebuildable ones. Anything else is refused with the reason; ADR 0005's carry-over stays Phase
  3's.
- **The confirms are a list main keeps** (Fly brief, decision 9), shown in the sidebar's top bar as held messages
  are, so 7.1's Fly page can list the same items.
- **Order:** right after 5.7 in the Execution queue, run beside it; 5.7 merges first.

## Plan

- [x] **P1 The asks, in main** (`src/main/asks/`): each ask has an id, the caller's session, its kind, the words of
  what will happen, its choices and its time. It is kept in memory and dropped when its caller ends. The window shows
  waiting asks in the sidebar's top bar beside held messages, each with *Confirm* and *Decline*. Nothing acts before
  *Confirm*. The tool answers at once ("waiting for the user's OK in Canopy"), and the outcome reaches the caller as
  a notice from Canopy through 5.6's delivery and log. The tools that act stay out of the session's allow list (ADR
  0021): Claude Code may prompt as well, but only the window's *Confirm* acts. Today every tool in `TOOLS` is allowed
  (`apiAllowRules` in `src/main/agents/claude/commands.ts`), so the allow list gets its own list of tools.
- [x] **P2 `start_session`:** a known repo (the caller's by default) and a place: its folder, a new worktree on a
  named branch from the default branch, or an existing worktree by its branch; an optional prompt of at most 8 KiB,
  typed and not sent once the adapter says Claude is ready, as *Start* from *Plans* does (5.2). After *Confirm* the
  window starts it through the same path as *Start*, since the terminal's size comes from the window: one entry point
  in main, `startFromMain`, asks the window to start a session in a folder with an optional name and typed prompt,
  which main keeps under a ticket the window's request carries back. 5.14's P4 starts its sessions through it too
  (coordinating session and 5.14, 2026-12-10). The confirm shows the repo, the place, the branch and the prompt's
  full text. A declined ask leaves no worktree, branch or
  session behind (the plans brief's criterion).
- [x] **P3 `remove_worktree`:** one of the caller's repo's linked worktrees, by its branch. In main, in order, stopping
  at the first that fails with its reason: nothing uncommitted or untracked (outside ignored files); the branch is
  merged: its head is in `origin/<default>`, or, when that fails and only in a repo whose *Issues* setting is on, its
  pull request is merged as the user's own `gh` or `glab` reports it, with ADR 0020's fixed arguments and the update
  and telemetry switches of `src/main/issues/cli.ts` (squash-aware, as ADR 0005 asks); no ignored files beyond the
  rebuildable ones (`node_modules/`, build output, links back to the main folder). The confirm says the worktree's
  Claude Code history stays under `~/.claude/projects/` (ADR 0005, step 4), and that a session running there ends
  first. `git worktree remove` without `--force`. Deleting the branch is a separate checkbox, off by default, run as
  `git branch -d`, never `-D`.
- [x] **P4 `end_session`:** its own session or another running in its repo, ended as the sidebar's stop ends it; the
  confirm names the session and its branch.
- [x] **P5 No confirm:** `show` offers the maintainer a link (a file at a line in *Files*, a file's diff in *Changes*,
  a row in *Plans*) as an entry in the caller's *Messages* tab, with the card's *✉ N new* mark (spike variant C,
  maintainer, 2026-12-10); it opens only when clicked, in that session's *Files* or *Changes*, or in *Plans*. A path
  is the caller's folder's own, checked in main (ADR 0013). `rename_session` sets the caller's own name: plain
  characters, at most 40, not another running session's name in its repo. The window gets each session's name (on
  the start and reopen results and the saved list, and a rename pushed to it), and a card shows its name, else its
  label, else *Session N*, with the label in its tooltip (maintainer, 2026-12-10): as messages and the `sessions` tool
  already name it (`shownName`). The sidebar, the `sessions` tool and messages show it at once; kept in
  `sessions.json` and passed with `-n` on a reopen, which is when Claude Code's own name changes (`-n` is read only at launch).
- [x] **P6 Docs:** ADR 0021 amended (the action tools, their own allow list, and the asks), and its `initialize`
  instructions in `src/main/api/protocol.ts` brought up to date (they name only the read tools and `message`); ADR
  0020 amended (the merged-PR check, *Issues*-on repos only); a dated note on ADR 0005 (a session's removal,
  the safe case only); dated notes on the sessions brief's decision 13 and the plans brief's decision 12;
  `docs/guide.md`.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [x] Unit: the asks list (confirm, decline, caller ended); `remove_worktree`'s checks on fixtures (dirty, untracked,
  unmerged, an ignored file outside the rebuildable list, rebuildable only, merged and clean); its merged-PR check
  (run only after the local check fails and only with *Issues* on, its fixed arguments and environment, a PR not
  merged); `rename_session`'s refusals; the allow list leaves out the action tools
- [x] e2e (`e2e/session-actions.spec.ts`, the fake `claude`): a session calls `start_session` for a new worktree and
  nothing exists until *Confirm*; *Decline* leaves no worktree, branch or session; *Confirm* gives a session there
  with its prompt typed and not sent; `remove_worktree` on a dirty worktree is refused with
  the reason and on a merged, clean one removes it, keeping the branch; `end_session` ends the other session after
  *Confirm*; `show` puts a link in the caller's *Messages* tab and a mark on its card, and the link opens *Files* at
  the line only when clicked; `rename_session`
  renames the sidebar's card; `show` and `rename_session` run with no prompt, the action tools are absent from the
  session's `--settings` allow list

### Manual verification
- [x] *(Deferred to after the merge, maintainer, 2026-12-10)* In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo that carries this branch's workflow (`CLAUDE.md`, sprint 5.5 retro):
  a session asks to start another in a new worktree, and the maintainer confirms it in the top bar; after that
  worktree's branch merges, a session asks to remove it, and the maintainer confirms it; a session renames itself and
  shows a file.
  Passed on `main` (2026-12-11, maintainer), in a dev Canopy from `main` with its own data folder, beside the packaged one, in `canopy-e1/batch-5.7`: a declined
  `start_session` left no worktree, branch or session, a confirmed one started a session with its prompt typed;
  `rename_session` and `show` needed no confirm, and the link opened *Files* at the line only when clicked;
  `remove_worktree` on the merged branch asked, ended the session there and removed the worktree, keeping the branch;
  `end_session` ended a session after *Confirm*

## Parallel work

Merge order (coordinating session, 2026-12-10): T5-17, then this branch, then 5.14, then 5.13. 5.14 and 5.13 declare
`merge_after` on this branch. This session has no `merge_after` tool yet (its Canopy predates 5.7's merge), so this
section keeps the order.

- **5.7 merge-order merged** on 2026-12-10 ([#64](https://github.com/eyalalon171/canopy/pull/64)) before this branch
  was cut: its tools are a block in `tools.ts` (`batch-tools.ts`), which this branch's block sits beside, and its
  ADR 0021 amendment comes before this branch's.
- **Beside 5.14 session-names** (maintainer, 2026-12-10), split from this sprint, which merges after it: both edit
  `sessions.ts`, `session-store.ts`, `worktrees.ts`, `src/main/agents/claude/`, `index.ts`, `src/shared/api.ts` and
  `src/preload/index.ts`; this branch adds the asks and the tools that act, 5.14 the names, labels and the start in
  added worktrees. 5.14 amends ADR 0021 after this branch. `start_session`'s session gets 5.14's name once both are
  in, and `rename_session`'s name is the one 5.14's naming keeps.
- **Beside 5.13 plans-several,** which merges after this branch and 5.14, and edits `tools.ts`, `session-api.ts` and
  the shared API too: each keeps the other's block. `show`'s plan row names a row as 5.13 leaves the ids; 5.13
  extends it to a plan's key.
- **Beside T5-17** (the waiting mark on the cards; code spans in the *Messages* tab), which merges first and edits
  `App.tsx`'s cards and the *Messages* tab's rendering (`MessagesLog.tsx`), where `show`'s entry goes. This branch
  owns the sidebar's top bar. T5-17 changes only `MessagesLog.tsx`'s `message-text` span (`codeSpans(e.text)` to
  `<code>` runs; coordinating session, 2026-12-10), so `show`'s entry renders its text through that span.
- **Other sprints' tests this one reshapes:** `e2e/messages.spec.ts` drives the *Messages* tab and the held bar; this
  branch adds an entry kind and a second bar beside the held one, and rewrites any of its waits that count bars or
  entries in the merge. `e2e/session-api.spec.ts` checks `tools/list`; this branch updates its list.
- **T2-30 api-light** merged on 2026-12-10: the `sessions` tool reports the window's light (*finished* or *seen*);
  the action tools leave it as it is.
- **T5-16** (`/worktree`) and **T5-18** (`src/main/batch/`) share no file with this branch.
- **5.12 batch-coordination** depends on 5.7 and comes after this sprint, 5.14 and 5.13.

## Decisions at start (maintainer, 2026-12-10)

- **`show`'s link is an entry in the caller's *Messages* tab** with the card's mark (variant C of four, a static
  mockup): the top bar stays for what needs a decision, and the card's room for T5-17's mark.
- **ADR 0021 amended**, not a new ADR; ADR 0005 gets a dated note.
- **`remove_worktree`'s merged check is squash-aware where Canopy may already ask `gh` or `glab`:** the head in
  `origin/<default>` first, then, in a repo whose *Issues* setting is on, a merged PR. ADR 0020 amended for it.

## Log

- 2026-12-10 — planned; seed: 5.7's *Decisions at planning*, the Fly brief (decision 9), and the maintainer's
  points of 2026-12-10 on sessions in added worktrees, names after the branch, and labels from Canopy's messages
- 2026-12-10 — split (maintainer): P1, P7, P8 and P9 went to sprint 5.14 session-names; P2–P6 and P10 renumbered P1–P6
- 2026-12-10 — opened (planned 2026-12-10); `show`'s place, the ADR and the merged check settled (*Decisions at
  start*)
- 2026-12-10 — 5.14 asked for the window's side of names and a start from main (coordinating session); both taken
  into P2 and P5, and the card's name first settled (maintainer)
- 2026-12-10 — P1 and P2 built: the asks (`src/main/asks/`), the ask bar, `CONFIRMED_TOOLS` out of the allow list,
  `startFromMain` with a ticket the window hands back, names in the window, and `start_session`
  (`src/main/api/action-tools.ts`). A prompt is one line: typed as keys, a newline would send it. Looked at in the
  hidden built app (two asks, a long branch, a switch away and back); `pnpm check` and the full `pnpm e2e` pass
- 2026-12-10 — `select: false` on a start from main, for 5.14's start in an added worktree (5.14; maintainer
  confirmed through 5.14)
- 2026-12-10 — P3 and P4 built: `remove_worktree` (`src/main/asks/remove-worktree.ts`; its three checks on real git,
  each run once with the check taken out, and they failed) and `end_session`. The merged-PR check
  (`src/main/issues/merged.ts`) trialled with `gh` 2.106.1 on this repo's merged 5.7 branch: `pr list -R <https url>
  --head <branch> --state merged --json number,headRefOid,baseRefName` gave #64 at its head and `main`. `glab`'s
  fields (`sha`, `target_branch`) are from GitLab's API reference, not a live run: no GitLab repo was at hand. The
  ask's text is plain: a line with backticks showed them raw, found in the screenshot. `git branch -d` refuses a
  branch merged into `origin/main` but not into the folder's own `main`; the notice says so and keeps it
- 2026-12-10 — P5 built: `show` (`src/main/asks/show.ts`) logs a link from the session to the user, settled and
  posted nowhere, in its *Messages* tab and its card's mark; `diff`'s path is checked with `--literal-pathspecs`
  (the test with `*` failed without it). `rename_session` refuses *Session N*, `you` and `Canopy` besides the rule.
  The e2e test was run once with the diff's selection taken out, and failed there. A link to *Plans* mounts it if it
  was never opened: the first run found the view missing
- 2026-12-10 — P6 written: ADR 0021 amended (the action tools, `CONFIRMED_TOOLS`, the asks, `show` and
  `rename_session`), ADR 0020 amended (the merged-PR check), a note on ADR 0005, notes on the sessions brief's
  decision 13 and the plans brief's decision 12, `docs/guide.md` (*Requests you confirm*, *Links and names*, the
  card's name), and the API's `initialize` instructions

## Close

- **Outcome:** sessions ask Canopy to act, each ask waiting in a bar at the top of the sidebar for the user's
  *Confirm*: `start_session` (a repo's folder, a new worktree from `origin/<default>`, or an existing one, its prompt
  typed and not sent), `remove_worktree` (the safe case only, never forced, the branch kept unless ticked) and
  `end_session`. `show` (a link to a file at a line, a diff or a plan row, in the caller's *Messages* tab) and
  `rename_session` need none. A card shows a session's name first. Code in `src/main/asks/`,
  `src/main/api/action-tools.ts`, `src/main/issues/merged.ts`, `src/main/main-starts.ts`, the window's `AskBar.tsx`;
  docs in ADRs 0021, 0020 and 0005, the sessions and plans briefs, `docs/guide.md`, `CLAUDE.md` and the README.
- **Tests:** `pnpm ci:local` passed at the close (967 unit tests, 38 e2e). Each new check was run once with its fix
  taken out and failed (the removal's checks, the literal pathspec, the diff's selection). The card's *✉ N new* for a
  `show` link is unit-tested only: the fake `claude` can't call a tool while another session is selected.
  `pnpm ci:report` on [#71](https://github.com/eyalalon171/canopy/pull/71)'s head c4d8175: `ci:local (macOS)` passed
  (3m35s) and `ci:local (Linux)` passed (1m53s). This session's Canopy predates 5.7's `gate` tool, so the result is
  recorded here only.
- **Manual verification:** deferred to after the merge to `main` (maintainer, 2026-12-10), in the maintainer's own
  Canopy: a session asks to start another in a new worktree, confirmed in the top bar; after that branch merges, a
  session asks to remove its worktree, confirmed; a session renames itself and shows a file. Passed there on 2026-12-11
  (maintainer), in a dev Canopy from `main` with its own data folder, beside the packaged one.
- **ADRs written:** none new. ADR 0021 amended (the action tools and asks), ADR 0020 amended (the merged-PR check), a
  note on ADR 0005.
- **Retro:**
  - *Surprises:* a `show` link to *Plans* did nothing when *Plans* had never been opened, since its button also mounts
    it (caught by the e2e run); raw backticks showed in the ask bar (caught by the screenshot); `git branch -d`
    refuses a branch merged into `origin/main` but not into the folder's own `main`, so a ticked deletion is kept,
    with the reason (left so: never forced, maintainer); the fake `claude` counts no `api` line as a prompt, so a
    session the e2e test reopens is sent a `prompt` first.
  - *Durable:* `CLAUDE.md` → *Working together*: a new way into an existing view opens it as the view's own button
    does (applied).
- **Deferred:** `remove_worktree`'s merged-MR check tried live with `glab` on a GitLab repo →
  [#70](https://github.com/eyalalon171/canopy/issues/70). The manual verification → after the merge (above).
- **Deviations:**
  ```yaml
  - action: none
    target: roadmap
    change: no downstream changes; the live glab check is issue #70
    rationale: every Plan item was built as planned
  ```
- **Next hint:** 5.14 brings `main` in and gives `start_session`'s session its name (`fromMain.name ?? sessionName(item)
  ?? worktreeSessionName`, agreed with 5.14); 7.1 can answer Canopy's asks from Fly.

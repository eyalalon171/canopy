---
sprint: "5.4"
phase: 5
title: The session API
status: in-progress
planned: 2026-12-09
opened: 2026-12-09
closed:
branch: sprint-5.4-session-api
base: main
depends_on: []
touches:
  - src/main/api/
  - src/main/agents/claude/args.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/index.ts
  - src/main/plans/
  - src/main/index.ts
  - src/shared/
  - electron-builder.yml
  - e2e/fake-agent/
  - e2e/session-api.spec.ts
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/scenarios.ts
  - docs/adr/
  - docs/research/briefs/plans-design-brief.md
  - docs/research/briefs/sessions-design-brief.md
  - CLAUDE.md
  - README.md
issues: []
---

# Sprint 5.4 — The session API

- **Phase:** 5 — Plans
- **Artifact:** every session Canopy starts can ask Canopy, through an MCP server Canopy passes to it, which sessions
  run where (repo, folder, branch, plan item, light) and what any known repo's plan holds; sessions started from the
  plan are named after their item; Canopy knows each session's inbox, ready for 5.6's messages
- **Goal:** a session can see the rest of the user's parallel work in Canopy without the user relaying it.
- **Seed:** [the sessions brief](../../research/briefs/sessions-design-brief.md) (2026-12-09) and the
  [plans brief](../../research/briefs/plans-design-brief.md)'s decisions 11 and 12

**Every Canopy session gets the API**, apart from the opt-in *Workflow plugin* (maintainer, 2026-12-09): reading
state and messaging aren't about keeping a plan, and 5.6 routes every message through it. This amends the plans
brief's decision 11 ("an MCP server in that plugin").

**Read-only in this sprint.** Messages are 5.6's, and starting a session from a session is 5.7's (sessions brief).
The `SendMessage` deny rule is **trialled here and applied in 5.6**, together with the message tool that replaces
it, so sessions don't lose Claude Code's own messaging in between (a change from the sessions brief's table, which
put the deny rule in 5.4).

## Plan

- [ ] **P0 The upgrade regression first** (maintainer, 2026-12-09, at the opening): Claude Code is 2.1.340 here, and
  the last `pnpm e1 checks` run was on 2.1.339. `pnpm e1 run --rounds 2 --sessions 2`, `pnpm e1 merge` and
  `pnpm e1 checks` (`CLAUDE.md`), so P1 measures on a version whose signals are known; the verdict in the Log, and a
  FAIL read in its report before P1
- [ ] **P1 Trial at the opening** (`CLAUDE.md`: the exact form shipped; nothing written that every session reads:
  `~/.claude.json`'s keys listed before and after), the real `claude` (Haiku) in the hidden window, one short session
  each:
  - an MCP server passed with `--mcp-config` (a string, not a file in the repo): it loads with no trust prompt, its
    tools are listed, the user's own MCP servers and plugins still load, and nothing is saved to `~/.claude.json`;
  - its transport: a stdio server that bridges to a Unix socket Canopy listens on (`nc -U`, as the hooks use, ADR
    0006), against a small script run by Canopy's own binary as Node (`ELECTRON_RUN_AS_NODE`); the first that passes
    is used;
  - an allow rule for Canopy's read tools in the session's `--settings`: in default mode, a read runs with no
    prompt;
  - `-n <name>`: the name shows in `/status` and `ListAgents`, and a message to it arrives (brief criterion);
  - `SendMessage` denied in one session's `--settings`: that session can't send, another started without it can
    (brief criterion; applied in 5.6);
  - the `SessionStart` hook's environment carries `CLAUDE_CODE_MESSAGING_SOCKET` (brief criterion).
  Recorded in the Log; the e2e fake replays what it measured
- [ ] **P2 The API socket in main** (`src/main/api/`): request and response, apart from the one-way hook socket (ADR
  0006); each caller identified as one Canopy session (per-session socket path or a per-session secret in its
  environment, settled by P1 and the ADR); a call from an unknown caller is refused
- [ ] **P3 The read tools**, each answered by main from what it already holds:
  - **sessions**: every session Canopy runs, in any repo: its name, repo, folder, branch, plan item (sprint 5.2),
    light, and PR (sprint 2.11);
  - **repos**: the repos Canopy knows, with whether each has a plan source;
  - **plan**: one known repo's plan across its open branches (ADR 0018), the same rows *Plans* shows, any repo not
    only the caller's.
  No tool reads a file a path names, or anything outside what *Plans* and the sidebar already show (ADR 0013)
- [ ] **P4 Passed to every session Canopy starts** by the Claude adapter (ADR 0004), beside `--settings` and
  `--plugin-dir`, with the read tools' allow rule in its `--settings` (ADR 0003 amended); `--mcp-config` and `-n`
  join the flags Settings refuses in *Extra arguments* (`args.ts`)
- [ ] **P5 Names:** a session started from a plan item is named `<repo>-<id>` with `-n` (`canopy-5.4`); a reopened
  session keeps its name; a session the user starts otherwise keeps Claude Code's own name
- [ ] **P6 The inbox:** the `SessionStart` hook reports `CLAUDE_CODE_MESSAGING_SOCKET`, and main keeps it per session,
  in memory only, never on disk; nothing is posted to it until 5.6
- [ ] **P7 A new ADR**, the session API: the socket and protocol, how a caller is identified, the read tools, what
  they may return, and decision 12's confirm rule for the actions 5.6 and 5.7 add. The plans brief's decision 11 and
  the sessions brief get dated notes (every session; read-only first; typing replaced by messages). `CLAUDE.md`'s repo
  map and product rules name the API
- [ ] **P8 `pnpm e1 checks`** (`CLAUDE.md`: a sprint that depends on a trial adds its check): `session-api` (the
  server loads with no prompt; a read returns this session's own entry) and `session-name` (`-n` shown, and the
  inbox reported at `SessionStart`)
- [ ] **P9 The README** says what sessions can ask Canopy, and that it's read-only for now

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] Unit tests in `src/main/api/`: each tool's answer from a model of sessions and plans; an unknown caller
  refused; a malformed request answered with an error, the socket left open for the next
- [ ] `args.test.ts`: `--mcp-config` and `-n` refused in *Extra arguments*, with the reason
- [ ] e2e (`session-api.spec.ts`, fake `claude`): the fake starts the MCP server from the config Canopy passed, calls
  *sessions*, and gets its own entry with its repo, branch and light, and the other session's
- [ ] **Brief criteria** (sessions brief, step 5.4):
  - a name given with `-n`: shown in `ListAgents` and `/status`, and a message to it arrives (P1, then
    `session-name`);
  - `SendMessage` denied in one session's `--settings`: it can't send; another started without it can (P1);
  - Canopy learns a session's inbox at its `SessionStart` hook: known within 2 s of the first hook, for every session
    Canopy starts (P1, then `session-name` and a unit test)

### Manual verification
- [ ] In a session Canopy started, ask Claude which other sessions are running and on which branches: it answers
  from the API, with no permission prompt, and matches the sidebar
- [ ] Ask it for another repo's plan: the rows match that repo's *Plans* view
- [ ] Start a sprint from *Plans*: its session's name in `/status` is `<repo>-<id>`

## Parallel work

One of seven worktrees started 2026-12-09, coordinated by the session `canopy-19`: sprints **5.8 issues**, **5.4**
and **2.12 artifacts**, tasks **T2-27**, **T5-7**, **T1-13** and **T1-11**. **Merge order:** the four tasks first, in
any order; then the sprints in the order they finish. Before the PR is marked ready, `main` comes in with a merge if
anything has merged, and `pnpm ci:local` runs again.

- **Owned here:** `src/main/api/` (new); the adapter's `args.ts` and `hooks.ts` changes (`--mcp-config`, `-n`,
  `SessionStart` reporting the inbox); `e2e/session-api.spec.ts`; the new session-API ADR.
- **Shared, one block each, commented `5.4`:** `src/main/index.ts`, `src/shared/api.ts`, `src/preload/index.ts`. The
  second to merge keeps both blocks. **T1-13** edits `main()` in `src/main/index.ts` and merges before this sprint
  (PR #35): five `startupStep = …` lines inside it, and a catch at the end of the file in place of `void main()`.
  Beside a `startupStep` line, keep both sides; the API socket (P2) starts under a `startupStep` of its own, so a
  failure to listen is named rather than reported under the step before it.
- **2.12 artifacts** also edits the adapter's `index.ts` (maybe `state.ts`), `tools/e1-harness/src/checks.ts` and ADR
  0003. This sprint's e1 checks (`session-api`, `session-name`) go in a block of their own; whichever merges second
  brings `main` in first and keeps the other's checks. Both amend ADR 0003 with a dated note: keep both.
- **5.8 issues** also writes a new ADR, edits `CLAUDE.md`'s product rules, `README.md`, `src/main/plans/` and
  `e2e/fake-agent/`. Whichever merges second takes the next free ADR number and keeps both rule lines. The *plan* tool
  (P3) reads plans through `src/main/plans/` as it stands and changes it only if it must. Two more shared files
  (coordinator, 2026-12-09): the plans brief, where 5.8 marks the Deferred row *GitHub Issues as a plan source*
  settled and this sprint dates a note on decision 11; and `tools/e1-harness/src/checks.ts`, where 5.8 adds
  `issues-cli` in a block commented `5.8`. The second to merge keeps both notes and every block.
- **T1-11** edits the e1 harness's `watch`, by its row, not its checks.
- No other sprint's e2e test drives what this one reshapes: it adds an MCP server and launch flags, and moves nothing
  in the window.

## Open questions

- **How a caller is identified:** a socket path per session, or one socket and a secret per session in its
  environment. *Recommendation:* whichever P1's transport makes simplest, written in the ADR; both keep one session
  from speaking as another.

## Log

- 2026-12-09 — planned; seed: docs/research/briefs/sessions-design-brief.md; the API in every Canopy session, apart
  from the workflow plugin (maintainer, 2026-12-09); the `SendMessage` deny rule trialled here, applied in 5.6.
- 2026-12-09 — opened (planned 2026-12-09), in a worktree beside 5.8, 2.12, T2-27, T5-7, T1-13 and T1-11. The Plan
  kept as written; the caller-identity question left to P1 (maintainer). Claude Code 2.1.340, newer than the last
  checks run (2.1.339): the upgrade regression runs first, as P0 (maintainer).
- 2026-12-09 — P0 on 2.1.340. `pnpm e1 run --rounds 2 --sessions 2`: every command+registry row PASS (C1–C4); the
  hooks-only interrupt FAIL as on every version. `pnpm e1 merge`: PASS. `pnpm e1 checks`: 20 PASS; WARN for
  `esc-early` and `permission-order` (the race didn't happen this run) and `statusline-pr` (no PR yet); **FAIL
  `plugin-survives`**, twice (`--only` rerun), at one assertion: after `/compact` the probe replies `PLUGIN-PROBE: 3`
  where it replied `PLUGIN-PROBE 3` on 2.1.339. Every other step's reply is unchanged. Claude Code took
  `/canopy-probe:probe 3` (its `UserPromptSubmit` came, no *Unknown command* on screen) and the reply carries the
  plugin's word, so the plugin survives `/compact`; the model's wording of the skill's reply changed after a
  compaction. The assertion is 5.3's, in a shared file: its fix waits on the maintainer. `~/.claude.json`: the same
  keys and projects before and after.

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

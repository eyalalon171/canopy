---
sprint: "5.4"
phase: 5
title: The session API
status: closed
planned: 2026-12-09
opened: 2026-12-09
closed: 2026-12-09
branch: sprint-5.4-session-api
base: main
depends_on: []
touches:
  - src/main/api/
  - src/main/sessions.ts
  - src/main/session-store.ts
  - src/main/agents/adapter.ts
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

- [x] **P0 The upgrade regression first** (maintainer, 2026-12-09, at the opening): Claude Code is 2.1.340 here, and
  the last `pnpm e1 checks` run was on 2.1.339. `pnpm e1 run --rounds 2 --sessions 2`, `pnpm e1 merge` and
  `pnpm e1 checks` (`CLAUDE.md`), so P1 measures on a version whose signals are known; the verdict in the Log, and a
  FAIL read in its report before P1
- [x] **P1 Trial at the opening** (`CLAUDE.md`: the exact form shipped; nothing written that every session reads:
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
- [x] **P2 The API socket in main** (`src/main/api/`): request and response, apart from the one-way hook socket (ADR
  0006); each caller identified as one Canopy session (per-session socket path or a per-session secret in its
  environment, settled by P1 and the ADR); a call from an unknown caller is refused
- [x] **P3 The read tools**, each answered by main from what it already holds:
  - **sessions**: every session Canopy runs, in any repo: its name, repo, folder, branch, plan item (sprint 5.2),
    light, and PR (sprint 2.11);
  - **repos**: the repos Canopy knows, with whether each has a plan source;
  - **plan**: one known repo's plan across its open branches (ADR 0018), the same rows *Plans* shows, any repo not
    only the caller's.
  No tool reads a file a path names, or anything outside what *Plans* and the sidebar already show (ADR 0013)
- [x] **P4 Passed to every session Canopy starts** by the Claude adapter (ADR 0004), beside `--settings` and
  `--plugin-dir`, with the read tools' allow rule in its `--settings` (ADR 0003 amended); `--mcp-config` and `-n`
  join the flags Settings refuses in *Extra arguments* (`args.ts`)
- [x] **P5 Names:** a session started from a plan item is named `<repo>-<id>` with `-n` (`canopy-5.4`); a reopened
  session keeps its name; a session the user starts otherwise keeps Claude Code's own name
- [x] **P6 The inbox:** the `SessionStart` hook reports `CLAUDE_CODE_MESSAGING_SOCKET`, and main keeps it per session,
  in memory only, never on disk; nothing is posted to it until 5.6
- [x] **P7 A new ADR**, the session API: the socket and protocol, how a caller is identified, the read tools, what
  they may return, and decision 12's confirm rule for the actions 5.6 and 5.7 add. The plans brief's decision 11 and
  the sessions brief get dated notes (every session; read-only first; typing replaced by messages). `CLAUDE.md`'s repo
  map and product rules name the API
- [x] **P8 `pnpm e1 checks`** (`CLAUDE.md`: a sprint that depends on a trial adds its check): `session-api` (the
  server loads with no prompt; a read returns this session's own entry) and `session-name` (`-n` shown, and the
  inbox reported at `SessionStart`)
- [x] **P9 The README** says what sessions can ask Canopy, and that it's read-only for now

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR
- [x] Unit tests in `src/main/api/`: each tool's answer from a model of sessions and plans; an unknown caller
  refused; a malformed request answered with an error, the socket left open for the next
- [x] `args.test.ts`: `--mcp-config` and `-n` refused in *Extra arguments*, with the reason
- [x] e2e (`session-api.spec.ts`, fake `claude`): the fake starts the MCP server from the config Canopy passed, calls
  *sessions*, and gets its own entry with its repo, branch and light, and the other session's
- [x] **Brief criteria** (sessions brief, step 5.4):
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
- **2.12's draft PR #39** likely merges first (coordinator, 2026-12-09): the adapter interface gains
  `SessionEvents.link`, so any `SessionEvents` or `SessionSink` fake here needs it once `main` comes in;
  `src/main/index.ts` gets a sink `link:` entry, a `sessionLinks.ended` line and an IPC handler after
  `openPullRequest`'s, each commented `2.12`; `api.ts`, `preload/index.ts` and the end of `CHECKS` get 2.12 blocks.
  Its close adds three lines to `CLAUDE.md` and a dated note on the design brief's *Light states*. Keep them all;
  `main` comes in once #39 merges, which also settles the `adapter.ts` and `sessions.ts` overlap.
- **T1-11** edits the e1 harness's `watch`, by its row, not its checks.
- No other sprint's e2e test drives what this one reshapes: it adds an MCP server and launch flags, and moves nothing
  in the window.

## Open questions

- ~~**How a caller is identified:** a socket path per session, or one socket and a secret per session in its
  environment.~~ Settled after P1 (maintainer, 2026-12-09): **one socket and a secret**, see the Log.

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
  compaction. `~/.claude.json`: the same keys and projects before and after.
- 2026-12-09 — **P0's FAIL fixed here** (maintainer, through the coordinator; no T1-14): 5.3's `plugin-loads` and
  `plugin-survives` take each probe reply as the word, an optional colon, then the arguments (`probeReplied` in
  `checks.ts`), with unit tests for both forms; its own `fix:` commit. Re-scored with `pnpm e1 analyze`, both saved
  2.1.340 runs have no FAIL. 2.12 and 5.8 treat the FAIL as known until 5.4 merges.
- 2026-12-09 — commit of the opening; `main` brought in (T1-13, T5-8), the Changelog's conflict kept both sides.
- 2026-12-09 — **P1 trial**, real `claude` 2.1.340 (Haiku), three short sessions in `canopy-e1/check-session-api`
  (trusted once, beforehand: the folder P8's check will use), `--permission-mode default`, about six turns. Every
  criterion passed:
  - **`--mcp-config` with a JSON string** naming two stdio servers: both connected ~220 ms after launch, before the
    input box, with no dialog or prompt of their own. `/mcp` listed 34 servers, the two with "1 tool" each, beside the
    user's own connectors and servers. MCP tools are deferred: Claude ran `ToolSearch` before its first call.
  - **The transport: `nc -U <socket>`** as the server's command, the socket one the trial listened on, speaking
    newline-delimited JSON-RPC (`initialize`, `tools/list`, `tools/call`). It passed, so Electron's binary as Node
    wasn't tried. **The server's process inherits the session's environment:** a second form,
    `sh -c '{ printf … "$CANOPY_SESSION" …; cat; } | nc -U <socket>'` as the hooks' forwarder does (ADR 0006), sent
    the session's own `CANOPY_SESSION` and a second variable as its first line.
  - **The allow rule** `mcp__canopy__sessions` in `--settings`' `permissions.allow`: the call ran with no prompt. The
    other server's tool, without a rule, showed a permission prompt (`PermissionRequest`): the rule is what lets it
    through. Tool hooks for these servers carry `tool_name: mcp__<server>__<tool>` and
    `mcp_server: {name, source: "dynamic"}`.
  - **`-n trial-5.4-a`:** `/status` shows *Session name: trial-5.4-a* and a *Peer address*
    (`uds:/tmp/cc-socks/<pid>.sock`), and the name sits on the input box's top border. Another session's `ListAgents`
    listed it; its `SendMessage` to the name arrived ~3 s later and started a turn: the receiver's `UserPromptSubmit`
    prompt is `<cross-session-message from="uds:…" from-name="trial-5.4-b" from-mode="prompting">…`, and its screen
    shows *Message from @trial-5.4-b*. (For 5.6: such a prompt isn't the user's.)
  - **`SendMessage` denied** in one session's `--settings` (`permissions.deny`): the tool is gone, `ToolSearch` finds
    no match, nothing was sent; the session without the rule sent. Applied in 5.6.
  - **The inbox at `SessionStart`:** in all three sessions the hook's environment carried
    `CLAUDE_CODE_MESSAGING_SOCKET` (`/tmp/cc-socks/<claude's pid>.sock`, the *Peer address*) and a
    `CLAUDE_CODE_MESSAGING_TOKEN` (recorded as set, never its value). `SessionStart` (`source: startup`) came ~230 ms
    after launch, the session's first hook, before any prompt.
  - `~/.claude.json`, hashed per key before and after: only Claude Code's usual counters, tips and per-folder `last*`
    stats changed; no `mcpServers`, `enabledMcpjsonServers` or `allowedTools` in any folder, no new key. The trial
    addressed only its own sessions' names.
- 2026-12-09 — **how a caller is identified** (maintainer, after P1): **one API socket**, and the server's command is
  `sh` and `nc`, as the hooks' forwarder is: its first line is the session's `CANOPY_SESSION` and a secret Canopy makes
  for each launch, passed in the session's environment and kept only in main's memory; main answers no call before
  that line matches a running session. Chosen over a socket per session: one short path (T1-13's 104-byte limit), and
  the secret isn't in `claude`'s command line, which `ps` shows.
- 2026-12-09 — **P2–P6 built**, unit-tested, `pnpm check` green (663 tests):
  - `src/main/api/`: `server.ts` listens on `<run dir>/api-<pid>.sock` (0600, its folder 0700, the hook socket's
    104-byte check); each connection's first line is `<session id> <secret>`, checked again at every request, so a
    session that ended is refused on a connection still open, and its connections are closed. `protocol.ts` answers
    MCP's `initialize`, `ping`, `tools/list` and `tools/call`; a malformed line gets an error and the connection
    stays. `tools.ts` holds `sessions`, `repos` and `plan` (by name or folder, any known repo, without the
    Changelog), all `readOnlyHint`. `directory.ts` is main's in-memory view of the running sessions and their inboxes;
    `callers.ts` the per-launch secrets. Tests run the real bridge (`sh` and `nc`) against the socket.
  - The adapter: `--mcp-config` sits before `--session-id`, since it takes several values; `-n` after
    `--plugin-dir`; the allow rules in the session's own `--settings`; `CANOPY_API_SOCKET` and `CANOPY_API_SECRET`
    in its environment, never inherited from an enclosing Canopy session. `SessionStart` runs its own forwarder,
    which adds `canopy_inbox`, only an absolute path of plain characters, so the envelope stays JSON. Settings refuse
    `--mcp-config`, `-n` and `--name`; `--strict-mcp-config` is allowed (it keeps Canopy's server).
  - Main: a session from a plan item is named `<repo>-<id>`; `sessions.json` keeps the name (optional, still
    version 1), and a reopen passes it again.
- 2026-12-09 — **e2e**: `session-api.spec.ts` with the fake `claude`, which takes `--mcp-config` and `-n`, runs
  `SessionStart`'s own forwarder with an inbox in its environment, and calls a tool through the bridge Canopy named
  (`e2e/fake-agent/mcp-call.ts`; it starts the server per call, where the real one holds it from launch, which
  Canopy's server answers the same way). A sprint from *Plans* is named `api-repo-1.3`, kept on a reopen; a session
  by hand reads both sessions, the repos and a plan. `main` brought in after 2.12 (#39): `inbox` beside its `link` in
  the adapter interface, `Sessions` and `index.ts`. `pnpm ci:local` green (703 unit, 28 e2e). The ADR is **0021**
  (coordinator: 5.8 writes 0020; whichever merges first takes 0020 and the other renumbers).
- 2026-12-09 — **P8, the e1 checks**, real `claude` 2.1.340 (Haiku), both in `check-session-api` (nothing newly
  trusted): **`session-api` PASS, `session-name` PASS**. The adapter's shell commands moved to an import-free
  `src/main/agents/claude/commands.ts` (re-exported by `hooks.ts`), so the harness runs the shipped config, bridge and
  `SessionStart` forwarder; a stand-in in the harness answers for Canopy's socket.
  - `session-api`, in default mode: no prompt at launch; the bridge's first line named the session and its secret;
    Claude Code sent **`server/discover`** before `initialize` (new since P1; Canopy's server answers it *method not
    found*, and Claude Code carries on), then `tools/list`; the read ran as `mcp__canopy__sessions` with
    `mcp_server: {name: canopy, source: dynamic}`, with no `PermissionRequest`, and the reply named the branch only the
    answer held. No `ToolSearch` this time.
  - `session-name`: `/status` shows *Session name: canopy-e1-probe*; the forwarder's envelope was JSON with the
    session's id and `canopy_inbox` = the *Peer address* (`/tmp/cc-socks/<pid>.sock`), 49 ms before the harness's own
    `SessionStart` report. `SessionStart`'s payload now carries **`session_title`**, the `-n` name.
  - Fixture cut from the run (only the fields the checks read), tests that each check fails on its own cause.
  - `~/.claude.json`, hashed per key before and after: only counters, caches and the folder's `last*` stats.
- 2026-12-09 — **the real `claude` in the hidden built app** (`CANOPY_USER_DATA_DIR` temporary,
  `CANOPY_HIDE_WINDOW=1`, no `ELECTRON_RENDERER_URL`; the repo `check-session-api`, a git repo for the run only), two
  sessions, one short Haiku turn in the second: *"Which sessions is Canopy running, and on which branches? Use
  Canopy's sessions tool."* It called `canopy` and answered both sessions on `main`, the other *idle* and itself
  *working (this session)*, as the sidebar showed. The maintainer's own default (auto mode) applied there, so the
  no-prompt rule is `session-api`'s to check, in default mode. `~/.claude.json`: counters and caches only.
- 2026-12-09 — **P7, P9:** [ADR 0021](../../adr/0021-session-api.md), the session API (accepted by the
  maintainer the same day): the transport, the caller's secret, the read tools and what they may return, the allow
  rule for reads only, decision 12's confirm for every action 5.6 and 5.7 add, names and the inbox. ADRs 0003 and 0004
  amended; dated notes in the plans brief (decisions 11 and 12) and the sessions brief (decision 13); `CLAUDE.md`'s
  repo map and a product rule; the README says what sessions can ask, read-only for now. ADR 0015 is unchanged: its
  "its own flags" covers `--mcp-config` and `-n`. The harness README lacks 5.2's and 5.3's checks (`ready-*`,
  `plugin-*`), not this sprint's to add.
- 2026-12-09 — **ADR 0021 accepted** (maintainer). **The manual checks wait until after the merge** (maintainer):
  run on `main` once 5.4 is in, as a task row added at the close: the maintainer's own Canopy runs `main`, which
  gets the API only with the merge.

## Close

- **Outcome:** every session Canopy starts or reopens gets Canopy's MCP server, `canopy`, with `--mcp-config`: a
  `sh` and `nc` bridge to one API socket in main (`src/main/api/`), each caller named by its session and a secret
  made per launch. Three read tools, `sessions`, `repos` and `plan`, run with no prompt through an allow rule in the
  session's own `--settings`. A session from a plan item is named `<repo>-<id>` with `-n`, kept on a reopen.
  `SessionStart` reports each session's inbox, kept in memory for 5.6. Settings refuse `--mcp-config`, `-n` and
  `--name`. The adapter's shell commands live in an import-free `commands.ts`.
  [ADR 0021](../../adr/0021-session-api.md); the README and the user guide say what sessions can ask. PR: to be
  opened as [#41](https://github.com/eyalalon171/canopy/pull/41).
- **Tests:** `pnpm ci:local` green on the branch with `main` (2.12, 5.8) merged in: 757 unit tests, 29 e2e tests,
  `session-api.spec.ts` among them. Unit tests run the real `sh` and `nc` bridge against the socket. `pnpm e1
  checks` on 2.1.340: `session-api` and `session-name` PASS; P0's full regression on 2.1.340 before the trial, with
  `plugin-survives` fixed (`probeReplied`). The real `claude` in the hidden built app answered which sessions run
  from the API. CI on [#41](https://github.com/eyalalon171/canopy/pull/41): the first run failed on macOS in
  `session-api.spec.ts`, which sent Enter before Canopy had typed the sprint's prompt (CI's runner is slower); the
  test now waits for it and for the fake's next `> `, as `plans.spec.ts` does (5e33c82). Then
  [green](https://github.com/eyalalon171/canopy/actions/runs/48309700157), both jobs.
- **Manual verification:** deferred to after the merge (maintainer), as T5-10: the maintainer's own Canopy runs
  `main`.
- **ADRs written:** 0021 (accepted); 0003 and 0004 amended.
- **Retro:**
  - *Surprises:* P0's `plugin-survives` FAIL was Haiku keeping a colon in its reply on 2.1.340, not the plugin;
    Claude Code sends `server/discover` before `initialize` and puts the `-n` name in `SessionStart` as
    `session_title`, both new since P1; `main` came in three times (T1-13, 2.12, 5.8), each with conflicts only in
    shared lists, kept both sides; Claude Code skipped `ToolSearch` in the e1 run where P1 saw it first.
  - *Do differently:* a commit went in with a lint error, `pnpm lint | tail` having hidden the exit code; caught and
    fixed in the next commit.
  - *Durable (applied):* `CLAUDE.md` → *Toolchain*: read a check's exit code, not only its trimmed output; the e1
    harness README: code a check runs as shipped lives in an import-free module (`artifacts.ts`, `commands.ts`).
    Recorded only: a look script's hand-written `repos.json` was refused as the format moved on; adding the repo
    through the stubbed picker worked.
- **Deferred:** the manual checks → T5-10; the harness README's missing 5.2 and 5.3 checks → T1-14; the
  `SendMessage` deny rule, trialled in P1 → 5.6, as planned.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.4 session-api
    change: 🟢 in the Sprints table and the Execution queue
    rationale: closed; the API read-only, names and the inbox as planned
  - action: add
    target: T5-10
    change: run 5.4's manual checks on main after its merge
    rationale: the maintainer's own Canopy runs main (maintainer)
  - action: add
    target: T4-8
    change: a shorter macOS CI job, on hold
    rationale: the macOS runner's wait, measured at this close; the maintainer doubts the impact
  - action: add
    target: T1-14
    change: the e1 harness README's checks table gains 5.2's and 5.3's checks
    rationale: found at this close; those rows are other sprints' (maintainer)
  ```
- **Next hint:** 5.6 messages next: the inbox is kept per session, the `SendMessage` deny rule was trialled in P1,
  and ADR 0021 holds the confirm rule its actions need.

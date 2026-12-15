# 0003 — Session state from hooks injected per session, plus the session registry

- **Status:** Accepted (2026-12-04, after experiment E1)
- **Date:** 2026-12-04
- **Sprint / PR:** proposed in 0.1; decided in [0.2](../sprints/phase-0/sprint-0.2-status-spike.md) from E1's
  results, with the maintainer

## Context

Canopy shows each session's state (working, needs you, finished, idle, exited). Claude Code reports state through
hooks configured in settings files. Adding hooks to `~/.claude/settings.json` would change every session on the
machine and risk the user's own configuration.

Experiment E1 (sprint 0.2) ran 21 real sessions and 271 scripted transitions against screen ground truth, with the
criteria registered in the design brief before the run:

- Hooks passed with `--settings` **add to** a project's own hooks; both fire (P4).
- Permission prompts: `PermissionRequest` fires at once (median ~50 ms after the dialog draws). The
  `Notification`/`permission_prompt` hook comes ~6 s later, too late for the 2 s criterion.
- Questions: `PreToolUse` for `AskUserQuestion` (and a `PermissionRequest`) — 21/21 within 61 ms.
- Working / turn ended: `UserPromptSubmit` / `Stop` — 147/147 within 268 ms.
- **Interrupts (Esc) fire no hook at all** — 0/20; a hooks-only light stays on *working*.
- `SessionEnd` arrives for `/exit` and double Ctrl-C, never for a killed process.
- Claude Code's **session registry** (`~/.claude/sessions/<pid>.json`, field `status`: `busy`, `idle`, `waiting`,
  then the file disappears) passed every criterion on its own, 0.1–0.3 s behind the hooks, and caught all 20
  interrupts within 0.2 s. It is undocumented.

## Decision

Canopy derives each session's state from three signals:

1. **Hooks, injected per session.** Canopy launches `claude --settings <canopy-hooks.json> --session-id <uuid>`;
   it chooses the session id, so every hook payload's `session_id` maps straight to a Canopy session. The hooks
   only observe: they never return a decision. Transport: [ADR 0006](0006-hook-transport.md). Hooks drive the light.
   **Canopy never writes the user's Claude Code settings.**
2. **The session registry, read-only, for one thing:** when it says `idle` while the hooks still say *working*, the
   turn has ended (an interrupt). Canopy reads only `<pid>.json` and its `status` field — never the `.key` files
   beside it.
3. **Process exit**, from the PTY Canopy owns, is authoritative for *exited*.

- *Amended 2026-12-04 (sprint 1.2, maintainer):* a sixth state, **background** — the turn ended but work Claude
  started (a background shell, a monitor, a background agent) is still running and will wake it. Measured on Claude
  Code 2.1.337 with one session: `Stop` lists the running shell in `background_tasks` and the registry's `status` is
  `shell`; when the shell ends, Claude is woken by a `UserPromptSubmit` whose prompt is a `<task-notification>`, and
  the next `Stop` lists nothing. So a `Stop` with running `background_tasks` means *background*; the registry, besides
  ending an interrupted turn, also ends background work that finished without waking Claude (its `status` changes to
  `idle`); prompts that are `<task-notification>`s aren't the user's. Still read: only `status` and `sessionId`.
- *Amended 2026-12-04 (sprint 1.2):* Esc on a question or a permission prompt also fires no hook (the maintainer saw
  a red light stay red). Measured on 2.1.337: the registry goes `waiting` → `idle` within 0.2 s, while answering makes
  it `busy`. So the registry also ends *needs you*, and Canopy reads it while a session is *working*, *background* or
  *needs you*.
- *Amended 2026-12-05 (sprint 1.5, [ADR 0010](0010-reopening-sessions.md)):*
  - **Reopening:** Canopy launches `claude --settings <canopy-hooks.json> --resume <id>`, measured on 2.1.337 to keep
    the id in every hook and in the registry.
  - **A second use of the registry:** before reopening a session, Canopy looks through the `<pid>.json` entries for
    one whose `sessionId` matches and whose process is alive. That's the conversation running in another terminal,
    so the reopen is refused. It reads only `sessionId` from each entry, and still never the `.key` files.
- *Amended 2026-12-05 (sprint 2.1, P13):* Claude's id for a session isn't fixed. `/resume` and `/clear` inside a
  session switch it to another conversation, measured on 2.1.337: a `SessionEnd` for the old id with `reason`
  `resume` or `clear`, then a `SessionStart` with the new id (`source` `resume` or `clear`); the registry entry's
  `sessionId` changes to it, and every later hook carries it.
  - **Canopy's own id** for a session is the one it launched with, and stays: hooks reach the session by it
    ([ADR 0006](0006-hook-transport.md), amended), not by `session_id`.
  - **The adapter follows the conversation:** a `SessionStart` with a new id makes it the one the session holds. The
    registry is read for that id, and late reports from the old one are ignored.
  - **A switch's `SessionEnd`** (`reason` `resume` or `clear`) doesn't end the session; a real exit still does
    (`reason` `other`). Re-scoring the E1 run with the changed rule gives the same verdict.
  - **Reopening** resumes the conversation the session last held ([ADR 0010](0010-reopening-sessions.md), amended).
- *Amended 2026-12-06 (sprint 2.4, T1-8, maintainer):* approving a permission prompt fires no hook until the
  approved tool finishes. The maintainer saw a light stay red while a command ran. Measured on 2.1.337 with a 10 s
  command: `PermissionRequest`, registry `waiting`, the approval, registry `busy` 0.15 s later, and `PostToolUse` only
  10 s after that. So **the registry also ends a wait the user answered:** its change from a *needs you* status
  (`waiting`) to `busy` turns *needs you* into *working*. Only that exact change counts, never a `busy` read on its
  own, so a read from before the prompt can't clear it. Answering an `AskUserQuestion` was unaffected:
  `PostToolUse` arrives within 0.1 s of the answer.

- *Amended 2026-12-06 (sprint 2.7, maintainer):* **a compacting session shows *working*.** Measured on 2.1.337
  (sprint 2.7 Log): `/compact` keeps the session id and sends no `SessionEnd`. It sends `PreCompact`
  (`trigger: manual`) and the registry goes `busy`; 2–6 s later the registry goes `idle` and a `SessionStart` with
  `source: compact` arrives under the same id. No `UserPromptSubmit` or `Stop` comes, so the light used to stay
  *idle* while Claude worked.
  - `PreCompact` is now one of the hooks Canopy passes, and it turns the light *working*. Work still running in the
    background stays *background*, so it isn't lost.
  - A `SessionStart` with `source: compact` doesn't change the state. An automatic compaction during a turn goes on
    *working* until the turn's own `Stop`, in either hook order.
  - A manual compaction is ended by the registry going `busy` → `idle`, as an interrupt is: the one signal that comes.
  - Two corrections to the 2.1 amendment, found by `pnpm e1 checks`. A real exit's `reason` isn't always `other`:
    `/exit` sends `prompt_input_exit`, and the rule ends the session on any reason but `resume` and `clear`. Command
    hooks are async, so a switch's `SessionStart` for the new id can arrive before the `SessionEnd` for the old one;
    the adapter switches on the `SessionStart` and ignores the old id's hooks after it.
  - Re-scoring the E1 run with the changed rule gives the same verdict as before.

- *Amended 2026-12-07 (sprint 1.6, T1-9 and T1-6, maintainer):* **a background agent, and an Esc before the first
  registry read.** Measured on 2.1.337 (sprint 1.6 Log):
  - A background agent that outlives the turn: the turn's `Stop` lists it in `background_tasks` with `type: subagent`,
    and then the agent's own `PreToolUse`, `PostToolUse` and `PermissionRequest` reach the session, each carrying the
    agent's `agent_id` and `agent_type`. The session's own hooks carry neither. The registry stays `busy` while the
    agent runs (a background shell gives `shell`), and goes `waiting` at its permission prompt. The agent's end wakes
    the session with a `<task-notification>`, as a shell's does. The maintainer saw the light stay *working*: the
    agent's tool hooks were read as the session's.
  - **A hook carrying `agent_id` comes from a subagent.** Its tool calls never start a turn: they leave *background*
    (and *finished*, *seen* or *idle*: *seen* since sprint 2.14) as they are. Inside a running turn the light is
    *working* anyway, so a subagent there changes nothing.
  - **The rule remembers that the turn ended** (`advance` in the adapter's `state.ts`), through a *needs you* that
    came after *background*. So a background agent's prompt is *needs you*, and once answered (the registry `waiting`
    → `busy`, or the agent's next tool hook) the light goes back to *background*, not *working*.
  - **Esc right after Enter:** the registry can go `busy` → `idle` before the prompt's `UserPromptSubmit` arrives, so
    the first read after it, a baseline, is already `idle` and no change ever comes; the light stayed *working* (T1-6).
    In the saved runs the registry was `busy` at most 0.11 s after a prompt's hook (54 prompts). So **a registry that
    reads `idle` at every read for 1 s after the session's last hook, while the light is *working*, ends the turn.**
  - Still read: only the registry's `status` and `sessionId`. `pnpm e1 checks` re-measures both (`background-agent`,
    `esc-early`), and re-scoring the E1 run with the changed rule gives the same verdict.
- *Amended 2026-12-08 (T1-10):* **a permission prompt's late `PreToolUse` doesn't end *needs you*.** Command hooks
  are async, so a prompt's `PreToolUse` can arrive after its `PermissionRequest`: in every saved E1 and checks run to
  2026-12-08 (79 permission prompts, 2.1.337 and 2.1.339), 2 did, 58 and 72 ms after. The light turned *working* with
  the dialog on screen, until the user answered; Esc still ended the turn.
  - `PermissionRequest` carries no `tool_use_id`, but its `tool_name` and `tool_input` equal its `PreToolUse`'s, key
    order included, in all 79. So **the rule remembers the tool call a waiting prompt asked about** (`advance` in the
    adapter's `state.ts`), and a `PreToolUse` for that same call, while the light is *needs you*, leaves it as it is,
    once. A `PreToolUse` for another call still ends the wait, as do the registry (Esc, an approval) and the tool's own
    `PostToolUse`. The call is forgotten when the light leaves *needs you*.
  - `pnpm e1 checks` asserts the race in `permission-order` (a WARN when every `PreToolUse` came first); its fixture
    is the 2026-12-07 run where it happened, which `main`'s rule failed in `esc-on-dialog`. Re-scoring the E1 runs with
    the changed rule gives the same verdict.
- *Noted 2026-12-08 (sprint [5.2](../sprints/phase-5/sprint-5.2-start-from-plan.md)):* **the registry entry's first
  appearance says the session is ready for input.** A session started from the plan has its prompt typed by main, and
  keys sent before Claude's input box exists are lost: the folder-trust prompt drops them. Measured on 2.1.339 (sprint
  5.2 Log): no hook fires at startup, the entry is missing while the trust prompt shows, and it appears, with a
  `status`, tens of milliseconds after the input box is drawn. Text typed then lands whole. So the adapter's
  `whenReady` polls for the entry every 100 ms from the session's start, and stops at its first `status`. If the user
  answers *No, exit*, the entry never appears and nothing is typed. The light doesn't change: this is a new use of
  the `status` already read, not a new field, and `pnpm e1 checks` re-measures it (`ready-after-trust`).

- *Amended 2026-12-08 (sprint [5.3](../sprints/phase-5/sprint-5.3-workflow-plugin.md)): the workflow plugin, beside
  the hooks.* A repo with *Workflow plugin* on ([ADR 0015](0015-settings.md), amended) has its sessions launched as
  `claude --settings <canopy-hooks.json> --session-id <uuid> --plugin-dir <Canopy's plugin>` (or `--resume <id>` in
  place of `--session-id`), for that session only; nothing is written to the repo or the user's settings. Measured on
  2.1.339 (sprint 5.3 Log, and `pnpm e1 checks`' `plugin-loads` and `plugin-survives`):
  - the plugin loads with no prompt of its own, and the user's own skills, plugins and MCP servers still load;
  - it stays loaded through `/clear`, `/compact` and `/resume <id>`. `--resume` doesn't remember it, so Canopy passes
    it again on a reopen;
  - its skills are named `/canopy:<name>`. A bare name reaches them only when the repo has nothing of that name: a
    repo's own command wins.

  The plugin changes no hook and no signal: the lights are read as before. The adapter passes the folder only when
  the launch asks for it (ADR 0004's `LaunchOptions.workflow`), and the folder is Canopy's to name
  (`AgentContext.workflowPlugin`), never the window's.

- *Amended 2026-12-09 (sprint [2.12](../sprints/phase-2/sprint-2.12-artifacts.md), maintainer): a published
  artifact, and the watch it arms.* Measured on 2.1.340 (sprint 2.12 Log, and `pnpm e1 checks`' `artifact-watch`):
  - **The publish** is a tool call to Claude Code's own `claude-artifacts` server, whose hooks carry
    `mcp_server: {name: "claude-artifacts"}`. Its `PostToolUse`'s `tool_response` is a list of text blocks, the first
    JSON with the artifact's `url` (`https://claude.ai/artifact/<id>`) and `title`. **The adapter reads those two
    from any `PostToolUse` of that server** and reports them as the session's link of kind `artifact` (ADR 0004's
    `SessionEvents.link`). Main keeps the address, opens it only when the window names the session and the kind, and
    only `https`; the window gets the title for the card's badge, never the address. Nothing else of the answer is
    read.
  - **The watch:** the publish arms a task that lasts until the session ends (`unwatch` fails locally, HTTP 403, and
    the model doesn't see it). Every later `Stop` lists it in `background_tasks` as `{type: "monitor", status:
    "running", description: "live updates for artifact <url> (auto-armed on publish)"}`, with no `command`; a real
    `Monitor` has the same `type` and carries its `command`. The registry reads `idle` with only the watch left
    (`shell` for a monitor or a shell, `busy` for an agent).
  - **The light stuck on *background*:** the registry's `idle` came 22 ms before the `Stop` in two of the trial's
    three turns. A read in that gap ended the turn; the `Stop` listing the watch then lit *background*, and polling's
    new baseline was already `idle`, so no change came to end it.
  - **So a task that is an artifact's watch isn't background work** (`isArtifactWatch` in the adapter's `state.ts`):
    a `monitor` with no `command` whose description starts `live updates for artifact`. A `Stop` with only watches
    left is *finished*, as one with nothing left. It's recognised from the payload, not from the registry
    (maintainer): should Claude Code change the text, the light falls back to *background*, and never hides a running
    shell. A comment sent to Claude on the artifact may wake a local session; it would arrive as a prompt, as any
    wake does (not measured).
  - Re-scoring the E1 runs with the changed rule gives the same verdict.

- *Amended 2026-12-09 (sprint [5.4](../sprints/phase-5/sprint-5.4-session-api.md), [ADR 0021](0021-session-api.md)):
  the session API, a name, and the inbox.* Every session is also launched with `--mcp-config '<JSON>'`, placed before
  `--session-id` or `--resume`. It names Canopy's MCP server, a bridge to Canopy's API socket. The session's own
  `--settings` allows the server's read tools (`permissions.allow`, `mcp__canopy__<tool>`), so in default mode they
  run with no prompt. A session started from a plan item also gets `-n <repo>-<id>`, passed again on a reopen.
  `SessionStart` runs a forwarder of its own, which adds the session's inbox (`CLAUDE_CODE_MESSAGING_SOCKET`) to the
  report as `canopy_inbox`. Every other hook keeps the forwarder it had. Measured on 2.1.340 (sprint 5.4 Log, and
  `pnpm e1 checks`' `session-api` and `session-name`): the server loads with no prompt and nothing is saved to
  `~/.claude.json`, and `SessionStart` carries the name as `session_title`. Nothing here changes a light. The
  `SendMessage` deny rule the sessions brief plans is 5.6's.

- *Amended 2026-12-09 (sprint [5.6](../sprints/phase-5/sprint-5.6-messages.md), [ADR 0022](0022-messages-between-sessions.md)): messages.* A session with the
  session API also gets `permissions.deny` for `SendMessage` and `ListAgents` in its own `--settings`, and the
  `message` tool joins its allow rules. A message Canopy posts to its inbox starts a turn whose `UserPromptSubmit`
  carries the message, wrapped in `<cross-session-message`; such a prompt never becomes the session's label. The
  state rule is unchanged. Measured on 2.1.340 (`pnpm e1 checks`' `inbox-post`).
- *Amended 2026-12-10 (T2-29): a conversation's start.* Beside the state, the adapter reports what each
  `SessionStart` says of the conversation the session now holds: `source` `startup` or `clear` a new one, with no
  turn yet; `resume` a resumed one, with turns; `compact` nothing, as the conversation goes on. It reports a
  `--resume` launch's too, whose id is the one it began with. The window's light reads it (*idle* or *seen*), so
  `/resume` no longer looks like `/clear`, and a `/clear` that changes no state (a reopened session before any
  prompt) still reaches the light. The state rule is unchanged. Measured in the saved e1 runs and on 2.1.341
  (`pnpm e1 checks`' `resume-clear-before-prompt`).
- *Amended 2026-12-13 (T1-18, maintainer): **the folder-trust prompt is *needs you*, read from the screen.*** A
  session in a folder Claude Code doesn't trust waits on the user at its trust prompt, and its light said *idle*.
  Nothing but the screen says the prompt shows. Measured on 2.1.346 (T1-18's trial, and `pnpm e1 checks`'
  `trust-needs-you`): the prompt is drawn about 0.2 s after the start, and then no hook comes and no registry entry
  appears until it's answered. In a trusted folder the entry and `SessionStart` come 0.26–0.41 s after the start (the
  `SessionStart` at startup is new since 5.2's 2.1.339, which sent none). Once *Yes, I trust this folder* is chosen,
  the input box is drawn 67 ms later, the entry appears at 112 ms (`idle` at 131 ms) and `SessionStart` with it;
  *No, exit* (exit 1) and Esc (exit 0) print that the folder isn't trusted and end the process, with no hook.
  - **The one exception to *Screen reading* below.** Until the session's first hook or its exit, the adapter reads the
    session's output (`SessionWatcher.output`, which main feeds with what the terminal gets) for the prompt's option,
    "Yes, I trust this folder", with the terminal's controls and spaces taken out (`trust.ts`): the real output places
    each word with a cursor move. Seen, and with the registry entry still missing, the light is *needs you*; the
    entry's first status or any hook ends it, and the light goes on from *idle*, as for a session that never showed the
    prompt (`advance` remembers that the wait is the trust prompt's). After the first hook the output is no longer read.
  - Why this exception and not a timeout on the missing entry: a slow start (a loaded machine, a cold start after an
    upgrade) would light *needs you* with nothing on screen, and ADR 0004 has an adapter report only what it detects.
    Words that change between versions are the reason screen reading was rejected; here the failure is safe. Reworded,
    nothing matches and the light stays *idle*, as before, and `trust-needs-you` fails on the next run after an
    upgrade.
- *Noted 2026-12-14 (sprint [5.19](../sprints/phase-5/sprint-5.19-activity.md), [ADR 0025](0025-activity.md)):* the
  adapter also builds a record per turn for *Activity*, from hooks it already gets: `prompt_id`, `prompt`,
  `last_assistant_message`, `background_tasks`, each `PreToolUse`'s `tool_name`, `agent_id` and edited path, and
  `PostToolUseFailure`. No new hook and no change to `--settings`. The state rule is unchanged; a turn it ends with no
  hook (an Esc) is recorded as *stopped*.
- *Amended 2026-12-14 (sprint [7.1](../sprints/phase-7/sprint-7.1-fly-watch.md)): **what *Fly* reads, and two task
  hooks.*** Each session's `--settings` also passes `TaskCreated` and `TaskCompleted` (async, no matcher), whose
  `task_subject` *Fly*'s feed shows as a task made or done. Claude Code fires them only when its task tools are on,
  which Canopy turns on with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` ([ADR 0015](0015-settings.md), amended). For a card the
  adapter reads, from hooks it already gets: `PermissionRequest`'s `tool_name`, `tool_input` and
  `permission_suggestions`; `AskUserQuestion`'s `questions` (each one's `question`, `header`, `multiSelect`, and its
  options' `label` and `description`); `ExitPlanMode`'s `plan`, never its `planFilePath` nor any file under
  `~/.claude/plans/`; and `UserPromptSubmit`'s wrapper, which says who started a turn (the user, a message with its
  sender's `from-name`, a background task, a subagent's report). The state rule is unchanged. Measured on 2.1.346
  (7.1's P2 trial, and `pnpm e1 checks`' `fly-permission`, `fly-question`, `fly-tasks` and `fly-message-turn`): a
  dialog's `PreToolUse` comes 0–10 ms before its `PermissionRequest`, and both task hooks fire inside the task tool's
  own `PreToolUse` and `PostToolUse`.
- *Amended 2026-12-14 (sprint [7.7](../sprints/phase-7/sprint-7.7-fly-inbox.md)): **what the user answered, and the
  whole prompt.*** For *Fly*'s detail the adapter also reads `AskUserQuestion`'s `PostToolUse` `tool_response.answers`,
  an object keyed by each question's text with the picked answer as a string, and nothing else of the response (not
  its `questions` nor `annotations`); and `UserPromptSubmit`'s whole `prompt`, which it already received, is kept in
  main's memory up to 64 KiB for *You asked*, while *Activity* still writes its first line. Neither is written to
  disk, and both go with the session. No new hook and no change to `--settings`. Measured on 2.1.347 (the e1 checks
  run of 2026-12-14, and `pnpm e1 checks`' `fly-answers`).

The mapping from signals to states lives in the Claude Code adapter ([ADR 0004](0004-agent-adapter-boundary.md)).
Its reference implementation and the measurements are in `tools/e1-harness/`; re-scoring the E1 run with this exact
rule passes every criterion.

## Alternatives considered

- **Install hooks into `~/.claude/settings.json`** — affects sessions Canopy doesn't own; must merge and undo cleanly.
- **Hooks only** — fails the no-stuck-lights criterion on every interrupt.
- **Registry only** — passes everything alone, but an undocumented file is the only source; one Claude Code update
  could break every light silently.
- **Screen reading** (the `esc to interrupt` footer) — Canopy owns the terminal, so it's possible, but it depends on
  on-screen text that changes between versions. Since T1-18 the folder-trust prompt is read from the screen, as nothing else
  signals it (amended 2026-12-13, above).

## Consequences

- The `--settings`, `--session-id` and (sprint 1.5) `--resume` flags and the hook semantics are dependencies. If the registry changes, only
  interrupt detection degrades. The E1 harness (`pnpm e1 run`, `pnpm e1 merge`, and since sprint 2.7
  `pnpm e1 checks` for each amendment's measurements) is the regression check to run
  after Claude Code upgrades.
- Sessions started outside Canopy show no state (brief decision 2).
- Hooks only take effect after the folder-trust prompt is accepted. That prompt defaults to "No, exit", so Canopy
  must never answer it blindly (Phase 1).
- *Amended 2026-12-15 (sprint [7.2](../sprints/phase-7/sprint-7.2-fly-answer.md), [ADR 0026](0026-answering-from-the-window.md)):
  **one synchronous hook, which answers only what the user picked in *Fly*.** Each session with the session API's
  secret gets a second `PermissionRequest` handler in its `--settings`, Canopy's answering hook (`timeout` 86 400 s).
  It waits for main, which replies only with the user's choice from *Fly* for that exact request, built by the adapter:
  `allow` or `deny`, an `updatedInput` with the question's answers or the plan as given, and `updatedPermissions` in
  the session's scope only (never a settings file). Otherwise it replies with no decision and the dialog is the
  terminal's, as before. Claude Code shows the dialog while the hook waits, an answer in the terminal wins, and the
  hook keeps running until main closes it, its timeout, or `SessionEnd`. The state rule is unchanged: the answer's
  `PostToolUse` or `Stop` moves the light as a terminal answer's does.

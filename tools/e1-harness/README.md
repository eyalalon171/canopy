# E1 harness

Experiment E1 from the [design brief](../../docs/research/briefs/canopy-design-brief.md): can Claude Code hooks,
injected per session with `--settings` ([ADR 0003](../../docs/adr/0003-per-session-hook-injection.md)), drive
Canopy's status lights? Sprint [0.2](../../docs/sprints/phase-0/sprint-0.2-status-spike.md).

The harness runs real `claude` sessions in pseudo-terminals it owns (node-pty), renders each screen with a headless
xterm, and receives hook events on one listener over two transports — `http` hooks and async `command` hooks that
forward to a Unix socket. Screen changes and hook arrivals share one clock, so latencies are comparable.

## Running it

Needs a signed-in `claude` on your PATH. **It runs real sessions on Haiku and uses your account's usage**, which is
why it isn't part of `pnpm check` or CI.

```bash
pnpm e1 smoke                          # one short turn per transport: proves the plumbing (~2 turns)
pnpm e1 run --rounds 7 --sessions 3    # the E1 scenarios (~84 short turns, ~3 minutes)
pnpm e1 merge                          # do --settings hooks add to a project's own hooks? (1 turn)
pnpm e1 checks                         # every other behaviour Canopy depends on (~15 short turns, ~30 s)
pnpm e1 checks --only <name>           # one scenario, or the scenario of one check
pnpm e1 checks --live-artifacts        # also the scenarios that publish a real private artifact (sprint 2.12)
pnpm e1 analyze <run dir>              # re-score a finished run, E1 or checks
pnpm e1 watch                          # the light, live, for a session you drive yourself (no tokens of its own)
```

`run` starts a fresh session per round and drives a plain turn, a permission prompt, an `AskUserQuestion`, an
interrupt (Esc) and an exit (`/exit`, double Ctrl-C or SIGKILL in rotation). It records when the harness acted and
when the screen showed each transition (`truths.jsonl`), every hook event over both transports (`events.jsonl`) and
the session registry's `status` changes (`registry.jsonl`), then scores four sources — command hooks, http hooks, the
registry, and the rule Canopy uses (command hooks + registry, ADR 0003) — against the E1 criteria in `verdict.md`.

Each run writes `tools/e1-harness/runs/<timestamp>/` (gitignored).

## `checks`: what else Canopy depends on

E1 measured the lights' original transitions. Canopy has since come to depend on more of Claude Code's behaviour,
each measured once in a sprint's trial. `checks` (sprint 2.7) re-measures them all. Twenty-five scenarios run at
once (twenty-six with `--live-artifacts`), each with short sessions in its own folder (`canopy-e1/check-<scenario>`; the
two of sprint 5.4 and 5.6's `inbox-post` share `check-session-api`, and 5.14's `subagent-handback` runs in
`check-background-agent`). Their hooks and status line are tagged with the scenario's name. Each
check scores one scenario:

| Check | Scenario | What it re-measures | From |
|---|---|---|---|
| `resume-keeps-id` | resume | `--resume <id>` keeps the id in hooks and the registry | ADR 0010 |
| `resume-twice` | resume | a second `--resume` runs too; both registry entries carry the id | ADR 0010 |
| `resume-unknown-id` | resume | an id with no conversation exits 1, with `SessionEnd` only | ADR 0010 |
| `resume-clear-before-prompt` | resume | `/clear` in a `--resume`d session before any prompt sends `SessionStart` with `source: clear` and a new id; the adapter's `conversationStart` reads it as `new`, and `--resume`'s as `resumed` (no tokens) | T2-29 |
| `compact-keeps-id` | switch | `/compact` keeps the id, sends no `SessionEnd`; the light shows *working* | ADR 0003 |
| `resume-in-session` | switch | `/resume <id>` switches the hooks' and the registry's id | ADR 0003 |
| `clear-switches` | switch | `/clear` switches to a new id; a later `/exit` still ends it | ADR 0003 |
| `statusline-shape` | statusline | the status line JSON's context, cost and `rate_limits` | ADR 0011 |
| `statusline-replaces` | statusline | a `statusLine` in `--settings` replaces the folder's own | ADR 0011 |
| `statusline-refresh` | statusline | an idle session re-sends its last numbers unchanged | ADR 0011 |
| `statusline-windows` | statusline | `rate_limits` holds no window the status line reference doesn't name (`five_hour`, `seven_day`, `spend_limit`); a new one is a WARN to read, as it may be the usage credits #55 waits for | T2-32 |
| `statusline-cost-switch` | switch | the cost: `/compact` keeps counting, `/resume <id>` takes that conversation's total, `/clear` starts at 0 | ADR 0017 |
| `statusline-cost-resume` | resume | the cost: `--resume <id>` starts from the conversation's total, not 0 | ADR 0017 |
| `background` | background | a background shell: `Stop` lists it, registry `shell`, a `<task-notification>` wakes Claude | ADR 0003 |
| `esc-on-dialog` | dialogs | Esc on a permission prompt or a question: no hook, registry `waiting` → `idle` | ADR 0003 |
| `approved-slow-tool` | dialogs | an approved slow command: registry `waiting` → `busy`, `PostToolUse` only at its end | ADR 0003 |
| `flags-and-hooks` | flags | `--bare` and `--safe-mode` skip `--settings` hooks; `--restricted` and `--setting-sources` don't | ADR 0015 |
| `background-agent` | background-agent | a background agent: `Stop` lists it (`type: subagent`); its tool hooks and its `PermissionRequest` carry `agent_id`; the registry never goes `idle` while it runs; the light stays *background* through them and after its prompt | ADR 0003 |
| `esc-early` | esc-early | Esc 20 ms after Enter: no `Stop`, the registry `idle`, often already when the prompt's hook arrives (WARN when not); the light leaves *working* within 1.5 s | ADR 0003 |
| `drop-paste` | paste | an image path pasted into the prompt becomes `[Image #N]`, typed it stays text; an escaped path shows as pasted (typed and cleared, never submitted) | ADR 0019 |
| `permission-order` | dialogs | each `PermissionRequest` names its `PreToolUse`'s tool call (`tool_name`, `tool_input`); a `PreToolUse` sometimes arrives after it (WARN when not); the light stays *needs you* until the prompt is answered | ADR 0003 |
| `statusline-pr` | pr | in a checkout whose branch has an open PR (this one's by default, `E1_PR_DIR` to point elsewhere), the status line's `pr` carries the `number` and `url` `gh pr view` gives, before the first prompt, and keeps them; its `review_state` is gh's (WARN when not, or when gh finds no PR) | ADR 0011 |
| `autocompact-point` | autocompact | with a 100k auto-compact window (`E1_AUTOCOMPACT_WINDOW` to change it; about 2¢), `total_input_tokens` × 100 / `used_percentage` is that window, and Claude Code compacts on its own in the turn that reaches 33k below it, then reports 0 | ADR 0011 |
| `issues-cli` | issues | what `gh` and `glab` print, read by Canopy's own parser (`src/main/issues/cli.ts`): a public repo's open issues parse with every field; no login and a refused token read as logged out, an unreachable host as offline; `gh issue view` tells a closed issue, a pull request and a missing number apart; `glab` gives at most 100 a page; `GLAB_CHECK_UPDATE=false` keeps it from checking for a new version. No `claude` and no tokens; a CLI that isn't installed, or `gh` not logged in, is a WARN | ADR 0020 |
| `plugin-loads` | plugin-loads | `--plugin-dir` with Canopy's `plugin/` and a probe plugin: the session starts with no prompt of the plugins' own, lists every skill Canopy's plugin ships (one per folder in its `skills/`, nine since sprint 5.9) as `canopy:<name>`, and keeps the user's own skills and MCP servers; a prefixed command with arguments runs the plugin's, a bare one the repo also has runs the repo's (a bare name only the plugin has: WARN when it doesn't reach the plugin's) | ADRs 0003 and 0015 |
| `ready-after-trust` | ready | in a fresh folder the registry entry stays missing while the folder-trust prompt shows, and text typed into it is dropped; in a trusted one the entry appears once the input box is drawn, and text typed on its first status lands in it (typed, never submitted; WARN when no trust prompt shows) | ADR 0003 |
| `plugin-survives` | plugin-survives | a plugin command still runs after `/clear`, `/compact`, `/resume <id>` and a relaunch with `--resume` and `--plugin-dir` | ADR 0003 |
| `artifact-watch` | artifact | **only with `--live-artifacts`** (it publishes a private probe, *Canopy e1 probe*, on your account: delete it after). The publish's `PostToolUse` carries the `https` link and title the adapter reads; every later `Stop` lists the watch it arms as a `monitor` with no `command`, a real `Monitor` beside it still counts as work; the light is *finished* with only the watch; the registry's `idle` came just before such a `Stop` (WARN when not) | ADR 0003 |
| `session-api` | session-api | the session API as the adapter passes it (sprint 5.4): `--mcp-config` with the bridge loads with no prompt, the bridge's first line names the session and its secret from the environment, and in default mode the allowed read runs as `mcp__canopy__sessions` with no permission prompt and its answer reaches Claude (one short turn; the harness answers for Canopy) | ADR 0021 |
| `session-name` | session-name | `-n` names the session in `/status`; `SessionStart`'s own forwarder reports the inbox, the session's peer address, within 2 s (no tokens). Both 5.4 scenarios run in `check-session-api` | ADR 0021 |
| `settings-env` | settings-env | the `env` a session runs with (T2-26): a settings file's beats the launch environment, the folder's local file beats its project file (a number taken as its string), and the files merge key by key, read from what the status line got at start (no tokens) | ADR 0011 |
| `inbox-post` | inbox-post | the adapter's post to a session's inbox (sprint 5.6), with its deny rules: an idle session starts a turn within 5 s, the prompt carries Canopy's `<cross-session-message from="canopy" …>` wrapper and the screen previews *Message from @<sender>*, a busy session reads it before its turn ends, and one posted while a permission prompt waits is held until the answer (three short Haiku turns) | ADR 0022 |
| `subagent-handback` | subagent-handback | a subagent's report in auto mode (sprint 5.14): a session started by a message posted to its inbox launches an agent, whose report reaches it as a `UserPromptSubmit` starting `<agent-message from="…">` (WARN when none came), and every prompt the session submitted itself, the message's included, is one `isUserPrompt` skips, so none labels the session (one short Haiku turn and a subagent's "ok") | sprint 5.14 |
| `turn-fields` | edit-paths | what *Activity*'s turn records read (sprint 5.19), from the same turn as the edit-paths check: every hook from `UserPromptSubmit` to `Stop` carries one `prompt_id`, `Stop`'s `last_assistant_message` is the reply (the word done), and each tool's `PreToolUse` has its `PostToolUse`. An Esc'd turn's missing `Stop`, which the record's *stopped* ending rests on, is `esc-early`'s (no extra tokens) | ADR 0025 |
| `prompt-argument` | prompt-argument | an ask's first command as `claude`'s own prompt argument (sprint 5.21), last after the user's extra arguments and a `--`, as the adapter's `claudeArgs` builds it, with nothing typed: three ~600-character plugin commands at once behind `--add-dir <folder>`, a flag of several values that takes a prompt with no `--`, and a plain prompt starting with `-`, each start exactly one turn with the text whole, the plugin's skill answering with its arguments; marks each start's order of registry statuses and hooks, which the e2e fake replays (four short Haiku turns) | ADR 0015 |
| `trust-needs-you` | trust | in a new repo the folder-trust prompt shows, the adapter's own `showsTrustPrompt` finds its words in the output, and no hook and no registry entry come while it shows; *No, exit* ends the process with no hook, saying the folder isn't trusted; in a trusted folder the words don't show before `SessionStart`, and the entry and `SessionStart` come at the start (T1-18; no prompt sent; WARN when no trust prompt shows) | ADR 0003 |
| `canopy-folder` | canopy | Canopy's own session's folder, which isn't a git repo (`canopy-e1/check-canopy`, stable): while a first start's folder-trust prompt shows the registry entry stays missing, so the adapter's ready signal waits; a later start meets no prompt and its entry appears (the stable folder is trusted on its first run; a fresh folder's prompt is `ready-after-trust`'s) | sprint 7.3, ADR 0008 |
| `canopy-resume` | canopy | `--resume <id>` in that folder sends `SessionStart` with `source: resume` and the id, and the conversation recalls a word said before the quit (two short turns) | sprint 7.3, ADR 0010 |
| `gh-telemetry-off` | gh-telemetry | `gh issue list` with Canopy's own arguments, runner and environment (`cliEnv`, `src/main/issues/cli.ts`), signed out: with `GH_TELEMETRY=log` alone it prints the event it would send, so `gh` still reads the variable; with `cliEnv` over that, it prints no payload; `gh --version`, the first-run check, records no event (WARN when it does: `ghEnv` turns it off, held to `cliEnv`'s variables by a unit test, as Node can't load `first-run.ts`); and no run reaches for the network. No `claude`, no login, no tokens; no `gh` is a WARN | T5-66, ADR 0020 |
| `tools-changed` | tools-changed | a session's tool list once the session API's tools change (T5-96): the harness's stand-in declares `tools.listChanged`; a session loads its probe tool with ToolSearch, the stand-in renames its parameter and sends `notifications/tools/list_changed`, and the session asks again; then `--resume` on a third name. Claude Code lists the tools again on the notification and on the resume, but the model keeps the schema it first loaded, and the transcript records no other: so Canopy names a tool's parameters in a refusal, not by `list_changed` (three short turns, in its own `check-tools-changed`) | T5-96, ADR 0021 |
| `worktree-rules` | worktree-rules | a session in a linked worktree of a repo of its own (`check-worktree-rules`, its worktree `check-worktree-rules-wt` beside it, both stable), each folder's `.claude/settings.local.json` allowing one rule of the scenario's: `/permissions`, searched, lists both rules, before any turn; then a Bash prompt's *don't ask again* saves its rule in the repo folder's file and leaves the worktree's unchanged, and no key is added to `~/.claude.json`. So a worktree Canopy makes gets no copy of the local settings, and removal takes an old copy the repo folder's only grew from as stale (one short turn) | T5-140, ADRs 0009 and 0005 |
| `prompt-typed` | prompt-typed | an ask's first command when its setup script failed or was skipped (sprint 5.21, P3; T5-143): an 8 KiB one-line prompt typed with the adapter's own `typePrompt`, in 128-character pieces 10 ms apart, on the registry entry's first status, shows whole in the input box with no `[Pasted text` chip; the same prompt in one write shows the chip (a WARN when it doesn't, as the pieces then show nothing); neither is submitted. A 200×100 terminal, so the whole prompt shows; each session killed with its prompt in the box (no prompt, no tokens) | sprint 5.17 (P1) |
| `queued-prompt` | queued-prompt | a prompt typed while a turn runs, which Claude Code queues (T7-66), in `check-background`'s folder with the tool's command allowed by the scenario's own `--settings`: typed during a Bash call it is submitted at once with the running turn's `prompt_id`, before the tool's `PostToolUse`, and the turn's one `Stop` answers it; typed while a turn only replies it is submitted with that turn's `prompt_id`, then runs after: the turn's `Stop`, then a `Stop` with a `prompt_id` of its own and no `UserPromptSubmit` before it, which `turns.ts` opens its turn at. A WARN when a prompt was typed too late to queue (two short turns) | T7-66, sprint 5.19 (P2), ADR 0025 |

**What a check runs as shipped comes from a module with no imports** (maintainer, 2026-12-09, sprint 5.4 retro).
Node runs the harness without a bundler, so it can't load the app's extensionless imports. The adapter's code that a
check must run exactly as Canopy does lives in an import-free module under `src/main/agents/<agent>/`:
`artifacts.ts` (2.12), and `commands.ts` (5.4: the hooks' forwarders, the session API's bridge and config).

The checks about the light also replay their hooks and registry reads through Canopy's own rule
(`src/main/agents/claude/state.ts`). They poll the registry as the adapter does, so a FAIL can mean Claude Code
changed, or that the rule no longer handles what it does.

A run writes `events.jsonl`, `registry.jsonl` (each entry's `status` and `sessionId`), `statusline.jsonl` (the
status line's JSON), `marks.jsonl` (when the harness acted, and the ids and pids it used) and `checks.md`: each check
with its verdict, then each assertion with what was measured. A scenario that stopped early writes `failures.txt`.
`rate_limits` comes only for subscribers, so its absence is a WARN, not a FAIL.

## As a regression check

Run these three after upgrading Claude Code:

```bash
pnpm e1 run --rounds 2 --sessions 2    # the command+registry rows must stay PASS
pnpm e1 merge                          # PASS
pnpm e1 checks                         # every check PASS (WARN only where checks.md says why)
```

A failure means a signal Canopy depends on changed. Read `verdict.md` or `checks.md`, then the screens in
`failures.txt`, before changing the adapter.

The screen patterns the harness uses as ground truth are in `src/scenarios.ts` (`SCREEN`); they were read from
Claude Code 2.1.336 and are the first thing to check when a run fails on a newer version.

## What it touches on your machine

- Test sessions run in stable folders under the system temp directory (`canopy-e1/<slot>`). The first time, Claude
  Code asks whether to trust each folder; the harness answers yes, and Claude Code records that in its own config,
  as it does for any folder you trust.
- It never reads or writes your Claude Code settings: hooks are passed with `--settings` for each test session only.
- It reads the `status` and `sessionId` fields of each test session's `~/.claude/sessions/<pid>.json` (read-only),
  never the `.key` files beside it.
- `checks` gives its status line scenario's folder its own `.claude/settings.json`, with a `statusLine` that writes a
  marker file, to show that Canopy's replaces it. It's a test folder, never one of yours.
- Permission scenarios create empty files `e1-<round>.txt` in the test folders.
- The paste scenario writes a 1-pixel `dot.png` and `notes dir/a file.md` in its test folder.
- The ready scenario starts one session in a new temporary folder and stops it at the folder-trust prompt, so that
  folder is never trusted, then deletes it. The trust scenario does the same in a new git repo, answering *No, exit*
  only while that option is selected; Claude Code writes nothing for it.
- The inbox scenario posts three probe messages, from `canopy-e1-sender`, to its own session's inbox, as Canopy
  does; it reads nothing from the inbox and never its token.
- The plugin scenarios write a probe plugin, `canopy-probe`, into the run's folder and pass it with `--plugin-dir`.
- The issues scenario runs your own `gh` and `glab` with fixed arguments: it reads the public issues of `cli/cli` on
  github.com with your `gh` login, and of `gitlab-org/cli` on gitlab.com with no login. Its logged-out runs use an
  empty config folder of their own, and its offline runs an unreachable proxy.
- The gh-telemetry scenario runs your own `gh` signed out, with an empty config folder and state folder of its own
  (its device id goes there, not in yours) and no token from your environment, through a local proxy that refuses
  everything, so nothing reaches the network; `GH_TELEMETRY=log` makes `gh` print its telemetry instead of sending it.

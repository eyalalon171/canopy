# 0015 — Settings: where they're kept and what each may do

- **Status:** Accepted (2026-12-06, maintainer)
- **Date:** 2026-12-06
- **Sprint / PR:** [2.4](../sprints/phase-2/sprint-2.4-settings.md)

## Context

Until sprint 2.4 every option was fixed in the code except one, each repo's *Second session* choice, which was a
dropdown in the sidebar. The brief (decision 6, amended 2026-12-06) gives Canopy a *Settings* view. The maintainer
chose what it holds: worktree defaults, the *Open in…* editor, terminal and editor text, and which `claude` runs with
what extra arguments.

Three of those decide what Canopy runs on the user's machine: an editor command, a path to `claude`, and arguments
passed to it. They're typed in the window, which is sandboxed (ADR 0007), and saved in a file the user can also edit
by hand. Canopy also relies on its own flags reaching `claude`: `--settings` carries the hooks behind every light
(ADR 0003), `--session-id` and `--resume` tie a session to its conversation (ADR 0010). And Canopy must never change
Claude Code's own settings.

## Decision

- **Where:** `settings.json` in Canopy's app data, under ADR 0008's rules: a `version` (1), atomic writes, readable
  only by the user, a file that isn't JSON set aside, a newer version's file left alone.
- **Each value on its own:** a missing or unusable field takes its default, so a first run, or a file edited by hand
  with one mistake, behaves as Canopy did before 2.4. The defaults are the values the code had fixed.
- **Shape:** `worktrees` (`newRepoChoice`, `base`), `editor` (`choice`, `command`), `terminal` (`fontFamily`,
  `fontSize`, `scrollback`, `editorFontSize`, and `editorWrap` since T2-16), `plans` (`sprintsStartIn`,
  `tasksStartIn`, since sprint 5.2) and `agents.claude` (`path`, `args`). An agent's settings sit under its
  adapter's name (ADR 0004), so another agent's can sit beside them.
- **Per-repo settings stay in `repos.json`:** the *Second session* choice and what Canopy does with worktrees it finds
  ([ADR 0009](0009-creating-worktrees.md), amended). Only the place they're changed moved, to the repo's page.
- **The window changes one named value at a time:** `getSettings`, `setSetting(key, value)` and an event when they
  change. Main knows every key, and checks each value twice before saving it:
  1. its type and range: a known choice, a font size from 8 to 32, scrollback from 1,000 to 100,000 lines, text with
     no control characters;
  2. what only this machine can say: the editor is found, the program or `claude` path is an executable file, and
     Claude's arguments split and pass the adapter's check.

  A refused value isn't saved, and its reason shows next to the field. At startup the machine checks run again on
  saved values. One that fails, such as a program since removed, is replaced by its default for that run, without
  saving over it, and the window says why.
- **What each setting may do:**
  - **Editor:** opens a session's folder when the user clicks *Open in…*, and at no other time. A known editor
    (VS Code, Cursor, Zed) opens through its app (`open -a` on macOS) or its command. A custom command is a program
    and its arguments, split with quotes but **never run through a shell**, with the session's folder added last.
    The program is an absolute path to an executable file or a name found on the login shell's PATH.
  - **`claude` path:** empty means the one found on the login shell's PATH, as before. Otherwise it must be an
    absolute path to an executable file, and it's used instead.
  - **Claude's extra arguments:** split the same way, never through a shell, and placed after Canopy's own flags, for
    sessions started or reopened from then on. The adapter refuses flags that would break what Canopy relies on, and
    names the flag:
    - its own flags;
    - flags that change the session's id;
    - flags that leave the terminal or run without one;
    - flags that stop the conversation being saved;
    - flags that skip `--settings` hooks. `--bare` and `--safe-mode` were measured to skip them on Claude Code
      2.1.337, while `--restricted` and `--setting-sources` keep them (sprint 2.4 Log).

    Flags that only change how Claude works (a model, a permission mode) are the user's choice and are allowed. The
    list lives in the Claude adapter and grows as Claude Code adds flags. It isn't a security boundary: the user can
    run anything they could type in a terminal. It keeps the lights and *Reopen* working.
  - **Terminal and editor text:** only how the window draws: font, size and scrollback in Claude's terminal and the
    shells, and the font size in Monaco. They apply to open panes at once.
  - **Worktree defaults:** the *Second session* choice a newly added repo starts with, and where a new worktree's
    branch starts: the repo's default branch, or the branch checked out in the repo's folder (ADR 0009, amended).
- **Claude Code's settings are never written.** Nothing here is copied into `~/.claude/settings.json` or a project's
  settings. Extra arguments reach `claude` on its command line, for sessions Canopy starts.

- *Noted 2026-12-07 (sprint [5.1](../sprints/phase-5/sprint-5.1-plans-view.md)):* a repo's page gains *Plan source*
  ([ADR 0018](0018-plan-format.md)): *None* or *Canopy format* with a path inside the repo. Like the worktree choices
  it's per repo, so it's kept in `repos.json`, not here. It runs nothing; main checks the path as ADR 0013 checks one
  (relative, no `..`, not under `.git`, no control characters) before saving it, and again before each read.
  *Noted 2026-12-10 (sprint [5.13](../sprints/phase-5/sprint-5.13-plans-several.md)):* *Plan source* also takes the
  repo's other roadmaps, each with its key, and *Look for plans in* (the whole repo, `docs/` only, or a folder inside
  it) says where Canopy looks for roadmaps to offer. Both are kept in `repos.json` as optional fields (`morePlans`,
  `planSearch`; no version change), run nothing, and are checked in main before they're saved: each path as the first
  plan's, each key by the format's rule and unique, the folder as a path inside the repo with no glob character.
- *Amended 2026-12-07 (sprint [2.9](../sprints/phase-2/sprint-2.9-terminal-links.md)): the editor opens a file from
  a terminal link.* Accepted 2026-12-07 (maintainer).
  - **Editor:** besides a session's folder on *Open in…*, the editor opens one file when the user ⌘-clicks its path in
    a terminal and the file is outside the session's folder ([ADR 0019](0019-links-and-drops-in-the-terminals.md)).
    Main resolves the path itself and opens only an existing regular file. The launch is the same: a known editor's
    app or command, or the custom command with the file's path added last, never through a shell.
- *Amended 2026-12-08 (sprint [5.3](../sprints/phase-5/sprint-5.3-workflow-plugin.md)): the workflow plugin,
  per repo.* A repo's page gains *Workflow plugin*, off by default. Like *Plan source* it's per repo, so it's kept in
  `repos.json` (a `workflow` field written only when on, read as off when absent; no version change).
  - **What it may do:** start the repo's sessions, new and reopened, with `--plugin-dir` at the plugin inside
    Canopy's own files ([ADR 0003](0003-per-session-hook-injection.md), amended). It runs nothing itself, and the
    window passes only a repo and on or off (`setWorkflowPlugin`): the folder is found by main, never named by the
    window. It applies to sessions started or reopened after it changes, and the field says so.
  - **Not a Claude Code setting:** nothing is copied into the user's or the repo's settings, and no plugin is
    installed or enabled. The user's own `--plugin-dir` in *Claude*'s extra arguments is allowed beside it: the flag
    is repeatable.
- *Amended 2026-12-08 (sprint [5.2](../sprints/phase-5/sprint-5.2-start-from-plan.md), maintainer): where the plan's
  items start, and the setup script.*
  - **Start in:** `plans.sprintsStartIn` and `plans.tasksStartIn` in *General* → *Plans*: *a new worktree* (the
    default), *the repo's folder*, or *ask each time*, for a sprint's or task's *Start*. A repo's page can set its own
    for each, kept in `repos.json` beside its other per-repo choices; unset, it follows *General*. They run nothing:
    they pick where a session starts ([ADR 0009](0009-creating-worktrees.md), amended).
  - **Setup script:** per repo, off by default, kept in `repos.json` as a path inside the repo (`.canopy/setup.sh`
    offered). Main checks the path as *Plan source*'s is (relative, no `.` or `..`, not under `.git`, no control
    characters or backslashes) and then on the machine: followed through links, it stays inside the repo's folder and
    is an executable regular file. Both checks run before it's saved, and the machine check again each time before it
    runs.
  - **What the script may run:** whatever it contains. Turning it on is the user's trust in that file, as running it
    in a terminal would be. Canopy runs the copy in the repo's own folder, **directly, never through a shell** (its
    `#!` line names the interpreter), once per worktree Canopy makes, in that worktree, with the shells' environment
    plus `CANOPY_REPO_PATH` (the repo's folder). It runs in a *Setup* tab beside Claude, whose start it doesn't hold
    up, and the tab shows its output and exit code. Canopy passes it no arguments and acts on nothing it prints.

- *Amended 2026-12-09 (sprint [5.8](../sprints/phase-5/sprint-5.8-issues.md)): *Issues*, per repo.* A repo's page
  gains *Issues* under *Plan*, off by default. Like *Workflow plugin* it's per repo, so it's kept in `repos.json` (an
  `issues` field written only when on, read as off when absent; no version change).
  - **What it may do:** run the user's own `gh` or `glab`, with fixed arguments and never through a shell, to read
    the repo's open issues while *Plans* shows ([ADR 0020](0020-reading-issues.md)). The window passes only a repo and
    on or off (`setIssues`): the remote, the host and the command are found by main. Nothing runs for a repo with it
    off.

- *Amended 2026-12-10 (sprint [5.14](../sprints/phase-5/sprint-5.14-session-names.md)): *Start a session in a new
  worktree*, per repo.* A repo's page gains it under *Worktrees*, **on by default**. It's per repo, so it's kept in
  `repos.json` (a `newWorktreeSession` field written only when off, read as on when absent; no version change, and
  an older Canopy that drops the field on its save turns it back on).
  - **What it may do:** when one of the repo's worktrees is added to the sidebar while Canopy runs (a found row's
    *Add*, or at once for a repo set to add found worktrees), start a session there, unless one runs there already:
    the same `claude` launch as any session, with its checked extra arguments, in a folder git lists as the repo's
    worktree. Not on launch for the worktrees already there, not in one Canopy made (its session comes from *Start*
    or the new session's choice), and not twice within 30 s. On a sprint's or task's branch, with the repo's plan on
    and the item in it, the command *Start* would type is typed, never sent. The setup script doesn't run: it runs
    only in worktrees Canopy makes.
  - **What it reads:** each repo set to add found worktrees, with this on, has `git worktree list` read every 10 s by
    main, focused or not, as the window reads it while focused. Nothing is fetched or written in the repo.
  - The window passes only a repo and on or off (`setNewWorktreeSession`). A session started this way doesn't take
    the selection, so keys typed in another session stay there; one from the user's *Add* does.
  - *Superseded 2026-12-12 (sprint [5.22](../sprints/phase-5/sprint-5.22-lead-branch.md), T5-52; the maintainer's
    choice at the batch's planning).* A worktree Canopy finds gets a row and **no session of its own**, whether the
    repo adds found worktrees at once or the user clicks *Add*: in T5-43's check a session sat idle for hours in the
    worktree a lead cut for its own plan branch. The user starts one from the row. The setting, its
    `setNewWorktreeSession` call and main's 10 s read of each repo's worktrees are gone; a `repos.json` that has
    `newWorktreeSession` still loads, the key ignored whatever its value and dropped on the next save. Worktrees
    Canopy makes itself keep their sessions (*Start*, the new session's choice, `start_session(s)`).

- *Amended 2026-12-12 (sprint [5.21](../sprints/phase-5/sprint-5.21-prompt-argument.md)): an ask's first command is
  `claude`'s own prompt argument.* A session started from `start_session` or `start_sessions` with a first command,
  which the user saw in full and confirmed, gets it as one more argument of the same `claude` launch, never typed.
  - **Where it goes:** last, after Canopy's own flags, the user's checked extra arguments and a `--`, as one argument,
    never through a shell. Without the `--`, a flag of several values at the end of the extra arguments
    (`--add-dir <dir>`) reads the prompt as another value, and a prompt starting with `-` reads as a flag (the sprint's
    opening trial on Claude Code 2.1.346). The adapter builds it ([ADR 0004](0004-agent-adapter-boundary.md)).
  - **What it may run:** the turn the prompt starts, as if the user had typed it. A prompt of one bare word (letters,
    digits, `-`, `_`) is refused at the ask, before any *Confirm*: `claude` reads its first argument as a command of
    its own when it names one, even after `--` (`claude -- doctor` ran `claude doctor`, which calls Anthropic's
    servers), so a prompt such as `update` would run a command, not a turn.
  - **Only at the first launch:** a reopen (`--resume`) never passes it, and it isn't kept in `sessions.json`.
  - **The setup script holds Claude's start, for such a session only.** In a worktree Canopy made with a setup script,
    the session exists at once, with its card and its *Setup* tab, but `claude` starts only once the script ended
    with 0, with the prompt; its terminal says so until then. A script that fails or can't start lets `claude` start
    with no prompt, and the command is typed and not sent, as before. A session ended while it waits starts nothing.
    Every other session's start is held up by nothing, as above. *Start* in *Plans* and a found worktree's command
    stay typed, never sent.

- *Amended 2026-12-12 (sprint [4.3](../sprints/phase-4/sprint-4.3-first-run.md)): first-run checks.* With no repo
  listed, the empty pane shows whether the agent is installed and signed in, and whether git and `gh` are there.
  They're not a setting, but they run programs on the user's machine, so they're named here.
  - **When:** as the pane opens while no repo is listed, and on its *Check again*. Never on their own once a repo is
    listed. The window asks with `firstRunChecks()` and gets each check's result; it passes nothing.
  - **What they run**, each with fixed arguments, never through a shell, in Canopy's environment with Claude Code's
    own variables removed (`shellEnv`), with a 10 s limit:
    - the agent sessions would run (*Settings → Claude*'s path, else `claude` found on the PATH), with the adapter's
      `--version`, then `auth status --json`, of whose answer only `loggedIn` is read
      ([ADR 0004](0004-agent-adapter-boundary.md)): its JSON also names the account, which is never kept;
    - **git:** on macOS, a `git` on the PATH other than `/usr/bin/git`, with `--version`; otherwise
      `/usr/bin/xcode-select -p`, and `usr/bin/git --version` inside the folder it prints, once that is an executable
      file. `/usr/bin/git` is never run: without Apple's developer tools it opens their installer. On Linux, `git
      --version`;
    - **`gh`:** found on the PATH, with `--version`, and `GH_NO_UPDATE_NOTIFIER=1`, `GH_PROMPT_DISABLED=1` and
      `GH_TELEMETRY=false`. Optional: only *Issues* and a removal's merged-PR check ([ADR 0020](0020-reading-issues.md))
      use it. Whether it's signed in isn't checked: `gh auth status` asks GitHub.

    None makes a network call: the sprint's opening trials ran each with outbound network denied, on Claude Code
    2.1.346 and `gh` 2.106.1 (sprint 4.3 Log, P1).
  - **What a failed check offers:** words, a command, and a page. **Canopy never installs anything** and never runs
    a fix. *Copy* puts a failed check's command on the clipboard through main (`copyFirstRunFix(id)`): the window
    names the check, and main copies the command its last run gave it, never text from the window. A page opens with
    `openLink`, as any `https` link ([ADR 0019](0019-links-and-drops-in-the-terminals.md)).

- *Amended 2026-12-13 (T5-63, maintainer; from T4-19's security pass): the setup script runs the version the user
  trusted.* Turning a script on trusted the file at that moment, but Canopy then ran whatever it held in each new
  worktree: a pulled change from a contributor ran with no new *Confirm*.
  - **What's kept:** the script's text as it was when the user turned it on, beside its path in `repos.json`
    (`setupTrusted`, only with `setupScript`; no version change). Its text, not a hash, so the change can be shown.
    A script that can't be kept as text (not UTF-8, a NUL byte, over 64 KB) can't be turned on, and says why. The
    window never gets the text but in an ask; it's forgotten when the script is turned off, and replaced when its path
    changes.
  - **Before each run,** after the machine check above, main reads the file and compares it with that text. The same
    text runs as before. Any other, or a script turned on before T5-63 with no text kept, **runs nothing until the
    user answers** in the session's *Setup* tab, which opens on the ask and marks the card *setup changed*: the change
    from the trusted version (all of it new when none was kept) in a read-only diff, and three answers:
    - **Run once:** runs this file here, and the next worktree asks again;
    - **Trust this version:** keeps its text as the trusted one, then runs it. Offered only when the text could be
      shown;
    - **Skip:** runs nothing in this worktree. An ask's first command is then typed, not sent, as on a failed setup
      (5.21 above), and the asker or the repo's lead is told.
  - **An answer runs only the text it was shown:** main reads the file again and, when it changed while shown, asks
    again with the new change. A file that couldn't be shown runs on *Run once* as it is, which the ask says.
  - **The machine check refuses a script that resolves into `.git`** too (from T5-62, [ADR 0014](0014-what-canopy-may-write.md)
    amended): a committed link such as `setup.sh -> .git/hooks/x` names no `.git` in its path.
  - **Not covered:** the file is read, then run by its path, so a write between the two runs unseen. The threat is a
    change pulled into the repo, not a process of the user's racing Canopy; nothing else on the machine runs as
    another user (T4-19).

- *Amended 2026-12-13 (sprint [5.26](../sprints/phase-5/sprint-5.26-setup-trust.md), from T5-84 and T5-79): one
  trust answers every ask for its text, and the repo's settings can trust.* A batch started after a pulled change
  asked once per worktree for one script, and a change could be trusted only once a worktree asked.
  - **One trust answers every ask for its text:** *Trust this version* keeps the text, then each other *Setup* tab
    of that repo and script waiting on the same shown text runs as a check after the trust would: the same text runs
    with no answer of its own, and a file that changed again since it was shown asks again with the new change. An
    ask that showed another text, or none, keeps waiting. *Run once* and *Skip* answer only their own tab.
  - **The repo's settings page** reads the script when it opens, through `setupState(repoPath)`: off, trusted,
    changed (the change from the trusted version, all new when none was kept), or unreadable, with why. The window
    names a listed repo only, and the path is the repo's own setting. The window now gets the text on that page too.
  - **Its *Trust this version* runs nothing:** `trustSetupScript(repoPath, script, text)` keeps `text` only when the
    repo is listed, `script` is its setup script, and the file, checked as before a run, still holds `text`; a file
    that changed since the page read it is refused with its state now. It then answers the waiting tabs as above.
  - **Still not covered:** the file is run by its path, as above (T5-78 stays open).
- *Amended 2026-12-13 (sprint [7.6](../sprints/phase-7/sprint-7.6-modes.md)): a batch's mode.* *General* → *Batches* has *A batch's mode starts as*
  (`modes.default`: *Manual*, the default, or *Semi-auto*), and each repo's page the same choice of its own with *Use
  the default* (`modes.repos`, keyed by the repo's folder; a value that isn't a mode, or a relative key, is dropped on
  read). Neither acts: each only pre-sets the *Semi-auto* tick on a batch's start ask ([ADR 0024](0024-merge-trains.md),
  amended). *All to manual* sets the default and every repo's own mode to *Manual*. No version change.
- *Amended 2026-12-14 (sprint [7.5](../sprints/phase-7/sprint-7.5-project-settings.md), the leads brief's decisions 7
  and 11): a repo's permission mode and spend figure.* Each repo's page has *Sessions* → *Permission mode* and *Spend
  figure a day*, kept in `settings.json` under `projects` (`permissionModes` and `spendFigures`, keyed by the repo's
  folder; a value that isn't one, or a relative key, is dropped on read). No version change.
  - **Permission mode:** *Your default* (none kept), *Manual*, *Accept edits* or *Auto* (`manual`, `acceptEdits`,
    `auto`; maintainer, 2026-12-14). `plan`, `dontAsk` and `bypassPermissions` aren't offered: the user's extra
    arguments can still pass them, as before.
  - **What it may do:** start every session Canopy starts or reopens in that repo, its worktrees and its lead
    included, with `--permission-mode <mode>`; *Your default* passes no flag. Canopy's own session belongs to no repo
    and never gets one. A change applies to sessions started or reopened after it, as the extra arguments do.
  - **Checked twice:** main takes only a listed repo's folder and one of the four values; the Claude adapter passes
    only a mode `claude` takes (`checkClaudePermissionMode`) and drops any other, since an unknown one makes `claude`
    exit at once (the sprint's opening trial on 2.1.346).
  - **Where it goes:** after the user's extra arguments and before a first prompt's `--`, so it wins over a
    `--permission-mode` in the extra arguments: given twice, the last one wins (the same trial; `pnpm e1 checks`'
    `permission-mode` re-measures it). The repo's page says so when the extra arguments name one.
  - **Not a Claude Code setting:** nothing is copied into the user's or the repo's settings, and the trial found
    nothing saved to `~/.claude.json` by any mode.
  - **Spend figure:** a positive number of dollars a day, up to 10,000, with at most two decimals; empty for none.
    It changes nothing about any session: when the repo's spend today passes it, *Activity* logs one row ([ADR
    0017](0017-usage-over-time.md), amended), and no mode, session or setting changes (the leads brief's decision 11:
    watched, not capped).
- *Amended 2026-12-14 (sprint [7.1](../sprints/phase-7/sprint-7.1-fly-watch.md)): Claude's task tools.* Canopy's
  sessions run with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` in their environment, so Claude keeps a task list whose hooks
  *Fly*'s feed reads ([ADR 0003](0003-per-session-hook-injection.md), amended). *Claude* → *Task tools*
  (`agents.claude.taskTools`) is *On for Canopy's sessions*, the default, or *Use when present*, which sets nothing.
  Either way a value the user's own environment already has is passed through unchanged, `0` included. Read at each
  launch, so it reaches sessions started after the change. No version change.
- *Amended 2026-12-16 (T5-116, maintainer 2026-12-15): a repo's *Ask with options*.* Each repo's page has *Sessions* →
  *Ask with options*, on by default, kept in `settings.json` under `projects.askInText` only for a repo the user turned
  it off for (keyed by its folder; any value but `true`, or a relative key, is dropped on read). No version change.
  - **What it may do:** while on, every session Canopy starts or reopens in that repo, its worktrees and its lead
    included, gets one line appended to Claude Code's system prompt with `--append-system-prompt`: ask a question with
    a few answers (a yes or no, a pick, an OK to commit, push or merge) with Claude Code's `AskUserQuestion`, the
    recommended option first, so *Fly* answers it in place with a key, and an open question in text. The line is the
    Claude adapter's own fixed text (`ASK_LINE` in `src/main/agents/claude/args.ts`): the window sends only the repo's
    folder and on or off, and no text of the window's, the repo's or a session's reaches it. Canopy's own session
    belongs to no repo and never gets it from a repo's setting: it has its own (T5-120, below). A change applies to
    sessions started or reopened after it.
  - **Checked twice:** main takes only a listed repo's folder and a boolean; the adapter adds its line only when its
    launch says so, and passes no other text.
  - **Beside the user's extra arguments:** `claude` keeps only the last `--append-system-prompt` it's given (the task's
    opening trial on 2.1.348, both orders and the `=` form; the same for two `--append-system-prompt-file`, while one
    of each applies both). So the adapter takes a `--append-system-prompt` out of the extra arguments and passes its
    text after the line in the one flag, after the rest of the extra arguments and before the permission mode and a
    first prompt's `--`; a user's `--append-system-prompt-file` stays as it is. With the setting off, the extra
    arguments pass unchanged.
  - **Not a Claude Code setting:** nothing is written to the repo's files or to the user's or the repo's settings, and
    the trial found nothing saved to `~/.claude.json`. `pnpm e1 checks`' `ask-line` re-measures that the line turns a
    question with a few answers into `AskUserQuestion` (and that without it the same question came in text), leaves an
    open question in text, and keeps a user's own appended prompt beside it.
- *Amended 2026-12-17 (T5-120, maintainer 2026-12-17): Canopy's own session's *Ask with options*.* Canopy's own
  session ([ADR 0021](0021-session-api.md), amended in sprint 7.3) belongs to no repo, though its questions reach
  *Fly* as a repo's sessions' do. *Claude* → *Canopy's session* → *Ask with options*
  (`canopySession.askWithOptions`), an app-wide setting on by default, gives it the same line the same way: the
  adapter's fixed `ASK_LINE`, appended with `--append-system-prompt`, a user's own such flag in the extra arguments
  kept after it in the one flag. Main takes only a boolean, through the generic setting call, and the window sends no
  text; it applies from the session's next start (a launch, *Restart* or *New conversation*). Nothing is written to its
  folder, the user's settings or `~/.claude.json`. No version change: a file without it reads as on.
- *Amended 2026-12-17 (sprint [7.4](../sprints/phase-7/sprint-7.4-full-auto.md)): a third mode.* `modes.default` and `modes.repos` take `full-auto`
  too, and the start ask's mode is a menu of the three, which they pre-set. A repo's page also shows its shadow count
  ([ADR 0027](0027-answering-for-the-user.md)), read-only. No version change.

## Alternatives considered

- **Settings in `repos.json`, or one file for everything** — one loader, but a corrupt or newer file would then lose
  repos and preferences together. ADR 0008 keeps one file per kind of data.
- **The window saves the whole settings object** — simpler to call, but main would have to diff it to know what to
  check, and a stale window could write back values it never showed. One key at a time keeps each check next to its
  value.
- **Extra arguments as one string run by a shell** — allows `$VAR` and `~`, but quoting, expansion and an injected
  `;` become Canopy's problem. Arguments split without a shell behave the same everywhere.
- **Passing Claude's settings through `--settings`** (a model, a permission mode) — Canopy already owns that file for
  its hooks. Merging the user's choices into it would make Canopy a second place for Claude Code's settings.
- **electron-store** — rejected in ADR 0008 for the same reasons.

## Consequences

- A new setting is a key in `SETTING_KEYS` with its check, a default, and a field on its page. A setting that runs
  something or touches the disk also gets a machine check and a line in this ADR.
- Claude Code adding a flag that breaks one of Canopy's needs means adding it to the adapter's list. Until then a
  user who passes it gets a session whose light or *Reopen* may not work.
- Settings apply to sessions started from then on. Running sessions keep the `claude` and arguments they started
  with.
- Revisit if settings need to differ per repo beyond the worktree choices (a per-repo base branch, a setup command:
  Phase 3).

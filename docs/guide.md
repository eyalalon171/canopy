# Canopy user guide

How to use Canopy once it's installed. The [README](../README.md) covers installing it, and a quick start from a
first session to a first batch.

- [Canopy's own session](#canopys-own-session)
- [Repos, sessions and worktrees](#repos-sessions-and-worktrees)
- [The lights](#the-lights)
- [A session's tabs](#a-sessions-tabs)
- [Plans](#plans)
  - [Several plans in a repo](#several-plans-in-a-repo)
  - [Issues](#issues)
  - [Starting from the plan](#starting-from-the-plan)
  - [The setup script](#the-setup-script)
- [The workflow plugin](#the-workflow-plugin)
- [Usage](#usage)
- [Open in your editor](#open-in-your-editor)
- [Settings](#settings)
- [Quitting and reopening](#quitting-and-reopening)
- [Sessions can ask Canopy](#sessions-can-ask-canopy)
  - [Requests you confirm](#requests-you-confirm)
  - [Links and names](#links-and-names)
  - [Messages between sessions](#messages-between-sessions)
  - [The merge order](#the-merge-order)
  - [A lead's batch, merged as a train](#a-leads-batch-merged-as-a-train)
  - [Manual, semi-auto or full-auto](#manual-semi-auto-or-full-auto)
- [What Canopy never does](#what-canopy-never-does)
- [Troubleshooting](#troubleshooting)

## Canopy's own session

Canopy starts a Claude Code session of its own with the window: the card named *Canopy*, pinned above every repo. It
belongs to no repo. Ask it about Canopy as a whole: *"how far is each repo's plan?"*, *"what is running, and what
waits on me?"*. It reads every repo's sessions and plans through [Canopy's tools](#sessions-can-ask-canopy), as any
session can.

**Starting a batch.** Ask it *"run T1-3 and T1-4 in my-app as a batch"*. In a repo whose [workflow
plugin](#the-workflow-plugin) is on, it asks to start a session in the repo's own folder with `/canopy:batch T1-3
T1-4`; you *Confirm* it, as any request. That session becomes the repo's lead and asks for its workers in turn. With
the plugin off, it says so and starts nothing. When the repo's lead is already running, it messages the lead instead;
a request to start a second one says so on its row.

What it can't do: end sessions, remove worktrees, or report a branch's gate. Those belong to a repo's own sessions
and its lead. Nothing it asks for happens before your *Confirm*.

It runs in a folder of its own inside Canopy's data, and picks up its conversation when Canopy starts again, with no
click. The first time, Claude Code asks once whether to trust that folder. It has no *Stop*; if it ends, its card
offers *Restart*, in its right-click menu when the sidebar is narrow. *New conversation* on its card (or in that menu)
starts it fresh, after asking when it runs: the next launch picks up the new conversation, and the old one stays with
Claude Code, where `/resume` finds it. `/clear` in it starts over too. It asks a question with a few answers as one
[Fly](#fly) answers with a key, unless *Settings* → *Claude* → *Canopy's session* → *Ask with options* is off.

## Repos, sessions and worktrees

**Before the first repo**, the window checks what Canopy needs on this machine, and says how to fix what's missing.
It runs no installer and changes nothing: each fix is a command to copy into a terminal, or a page to open. Run
*Check again* once you've fixed one.

| Check | When it fails |
|---|---|
| Claude Code installed | `curl -fsSL https://claude.ai/install.sh \| bash`, from [Claude Code's setup page](https://code.claude.com/docs/en/setup). If `claude` runs in your terminal but not here, give its full path in *Settings → Claude* |
| Claude Code signed in | `claude auth login`, or run `claude` and sign in |
| git installed | macOS: `xcode-select --install`, Apple's command line developer tools. Linux: your package manager's `git` |
| GitHub CLI (`gh`) installed | Optional: only *Issues* in *Plans*, and the merged pull request a worktree's removal checks, use it. `brew install gh`, or [its page](https://cli.github.com) |

The checks run only while no repo is listed, and make no network call.

**Add a repository** with *Add repository…* at the top of the sidebar. It must be a git repository. Adding one of its
worktrees' folders adds the repo itself, with that worktree under it.

**Start a session** with the **+** on a repo's row, or on a worktree's row to start it in that worktree. Each session
is the `claude` CLI, started by Canopy in that folder. It shows as a card under the repo or worktree it runs in
([A session's card](#a-sessions-card)).

**A second session on a repo** asks where to run, because two sessions in one folder edit the same files:

- **A new worktree** (the default once the repo has a session): a new branch, named as you choose, in a new folder
  beside the repo, `<repo>-<name>`. It starts from the repo's default branch (`origin/HEAD`, else `main` or `master`),
  or from the branch checked out in the repo's folder (*Settings → General*).
- **An existing worktree** of the repo.
- **The repo's own folder**, sharing it with the session already there. Canopy says so in the pane's header.

Each repo can skip the question: *Settings →* the repo's page *→ Second session* is *Ask each time*, *A new worktree*
or *The repo's own folder*.

**Worktrees you make yourself** (with `git worktree add`, or another tool) show up greyed under their repo, to add or
dismiss. A repo's page in Settings can add them at once instead, or hide them.

**A worktree you add gets a row, not a session.** A worktree made outside Canopy and added to the sidebar, by its
*Add* or at once, starts nothing by itself: start a session from its row's **+** when you want one. Worktrees Canopy
makes itself get their session as they're made.

**Repos and worktrees fold** with the arrow beside their name; Canopy remembers which are folded.

**Stop** on a running session's card ends it, after asking. **Remove** on a repo's row (on hover) takes it out of the
list once its sessions are stopped; nothing on disk changes. **Remove** on an ended session's card takes it out of the
list; its conversation stays with Claude Code. Canopy has no button to remove a worktree yet: a session can
[ask Canopy](#requests-you-confirm) to remove a merged one, which you confirm, or remove one with `git worktree
remove`. A worktree removed outside Canopy shows ⚠ on its title, struck through, with a *folder gone* chip, and its
sessions say *folder gone* too. Hide it with the × on its title once its sessions are removed.

### A session's card

Each session's card has two lines. The first is its name, if Canopy or the session gave it one (`weather-cli-2.2` from
the plan, `weather-cli-T2-3` or `weather-cli-fix-scroll` in a worktree on that branch, or one the session chose), else
*Session N*, numbered per repo and kept across restarts, then its pull request and its artifact, if it has them, and
*Stop*, or *Reopen* and × once it has ended. The second is its branch, its context bar and how long since its light
last changed. The branch shows only when it isn't the branch of the title the card sits under, for example after
Claude switched branches. Hover over the card for its branch and folder in full, and for its label: your first
prompt (Claude's own, such as a subagent's report, never labels it). Sessions and Canopy's notices call a session by
the name on its card; a message may also name it by its label.

**A pull request** shows as a badge once Claude Code finds one open for the session's branch, as its own footer does:
`#14` for a GitHub pull request, `!7` for a GitLab merge request. Its dot says where the review is: grey for a draft,
yellow while a review is pending, green when approved, red when changes are requested. Click it to open the pull request
in your browser. It goes once the pull request is merged or closed.

**An artifact** shows as a badge with a small orange page once Claude publishes one in the session (a Claude artifact,
private to you until you share it). Hover over it for its title; click it to open the artifact in your browser. It shows
the latest one, and goes when the session ends.

**The sidebar's width:** drag its right border to make it narrower or wider, from 150 to 360 pixels; the border lights
while you hover or drag it, and the terminals refit once you let go. Double-click the border for its usual width,
240. Canopy keeps the width when you quit.

**The compact look:** below 180 pixels each card has two lines. The first is its light, its name and its marks as
dots: red while it asks you, purple for an open pull request (click it to open it), amber when its setup script
changed (click it for the *Setup* tab). Hover over a dot for what it means. The second is its context as a %, and on
the right its branch's place in the merge order (`1 · clear`, `2 · needs main`, `waits`), as its worktree's title row
shows it in the full look. The worktree title rows go: a worktree with sessions shows only their cards, and one with
none keeps a slim row. Right-click a card for what its title row and its buttons offer: *Stop* (or *Reopen* and
*Remove*), a new session in its worktree, and its branch's *Hold* and *Put ahead*. A repo's ✉ and **+** show when you
hover over its row, and *Add repository…* reads *+ Add*. Drag the border past 180 pixels for the full look again.

## The lights

Each session has a light: a bar down its card's left edge and a dot, each with its own colour and shape, so they read
without colour too. The selected session's header names its light on a pill. Hover over a light for its meaning, or
click the **?** beside *Canopy* for all of them.

![The lights' legend open over the window](images/lights.png)

| Light | Meaning |
|---|---|
| **Starting** | Claude is starting up. |
| **Working** (blue, pulsing) | Claude is working on your prompt. |
| **Running in the background** (blue ring, striped bar) | The turn ended, but something Claude started is still running: a background shell, a monitor or an agent. The watch Claude keeps on an artifact it published doesn't count: with only that left, the turn is *finished*. |
| **Needs you** (red, a wider bar with a glow) | Waiting for your answer: a permission or a question. |
| **Finished** (green) | The turn ended and you haven't looked at it yet. |
| **Seen** (green ring, hollow green bar) | The turn ended and you've seen it. |
| **Idle** (grey ring, hollow bar) | Nothing has run in this conversation yet. |
| **Exited** | Claude has exited. |
| **Closed** | From an earlier run. Reopen it to go on. |

A *finished* session turns *seen* once you select it, and stays green until it starts a new conversation: `/clear`
makes it *idle*, in a reopened session before its first prompt too. `/resume` keeps it *seen*, as the resumed
conversation has turns. A reopened session with a conversation starts *seen*. A compacting session (`/compact`) shows *working* until it's done, then *seen* again.
`/resume` and `/clear` inside a session keep its card; it follows the conversation it switched to.

The lights come from hooks Canopy passes to each session, plus Claude Code's own record of each session's state
(`~/.claude/sessions/`), read-only. If a light looks wrong, see [Troubleshooting](#troubleshooting).

## A session's tabs

The pane on the right shows the selected session, in tabs. The header above them shows its repo, branch, name and
usage, and *Open in…*. A *Messages* tab after *Files* shows the session's own [messages](#messages-between-sessions), sent and received.

### Claude

The session's own terminal: Claude Code exactly as in any terminal. Shift+Enter starts a new line in the prompt.
Keys typed before Claude has started are kept and sent once it has. Each terminal keeps its scrollback (10,000
lines by default) when you switch sessions.

### Changes

![The Changes tab of a worktree's session: two changed files, a diff, and the branch's history](images/changes.png)

- **Uncommitted changes** against `HEAD`, grouped as VS Code groups them (*Staged* and *Changes*, new files with a
  *U*), with a count on the tab. Click a file for its diff. Changes only in whitespace are hidden until *Show whitespace* is on.
- **Whether the branch is pushed**: commits to push (↑) and to pull (↓), or *not published*. This is measured against
  your last fetch, and Canopy never fetches; the line says when that was (*fetched 3 h ago*, *never fetched*).
- **Graph**: the branch's history, with its upstream and the default branch. Click a commit for its files and their
  diffs.

*Changes* only reads. Commit, push and the rest happen in Claude, a shell tab, or your editor.

### Files

![The Files tab: the folder as a tree and a file open in the editor](images/files.png)

The session's folder as a tree. Ignored files are dimmed, and changed files carry their *Changes* letter. Right-click
for *New File*, *New Folder*, *Rename…* and *Move to Trash*; drag a file onto a folder to move it. Click a file to
open it in the editor for light edits, and save with ⌘S. If the file changed on disk meanwhile (Claude may well have
changed it), Canopy asks before saving over it. Deleting asks first and moves the file to the Trash.

Each file you open gets a tab above the editor, so several are a click away. A tab keeps its unsaved edits, its place
and its undo history while another shows, and a dot marks the ones with unsaved edits. Close a tab with its ×, a
middle click or ⌘W; one with unsaved edits asks first. The tabs stay while you switch sessions, until Canopy quits.

### Shells

Shells open in a panel under the session's tabs, and the panel stays put whichever tab shows, so a test watcher
stays in view beside Claude or a diff. *Shells* at the right of the tabs, or ⌘T, opens your login shell in the
session's folder; *+ New shell* in the panel opens another. Each shell's tab shows the program running in it. ⌘J
hides and shows the panel, and its top edge drags to resize it. ⌘W closes the shell you're typing in, after asking if
a command is still running. Shells end with their session.

### Links and dropped files

In Claude's terminal and the shells, hold ⌘ (Ctrl on Linux) over a file path or a web link to underline it, and
⌘-click to open it. Resting the pointer on one says where it will open.

- **A path inside the session's folder** opens in *Files*, with its folders expanded. With a line number
  (`src/app.ts:42`, or `:42:7`), the editor goes to that line. A relative path is read from the session's folder.
- **A path outside it**, such as a plan Claude wrote under `~/.claude/plans/`, opens in the editor you chose for
  *Open in…*. Only existing files are links.
- **A web link** (`http`, `https`) opens in your browser. No other kind of link opens.

A plain click selects text as before and opens nothing.

**Drop a file** from the Finder onto Claude's tab or a shell to type its path at the cursor, as Terminal does: the
full path, with spaces and other special characters escaped. Several files are typed one after another. An image
dropped onto Claude's tab becomes an image in the prompt, as it does in Terminal. Dropping onto a tab's name (*Claude*
or a shell) types the path there and opens the tab, which is how a file dragged from *Files* reaches a terminal.

### Shortcuts

| Keys | What |
|---|---|
| ⌘T | New shell |
| ⌘J | Show or hide the shells |
| ⌘W | Close the shell you're typing in, or the open file's tab in *Files* |
| ⌘1, ⌘2, ⌘3 | *Claude*, *Changes*, *Files* |
| Ctrl+Tab, Ctrl+Shift+Tab | Next or previous tab |
| ⌘, | Settings |
| ⌘-click | Open a path or link in a terminal |

## Plans

**Plans**, above *Usage* in the sidebar, shows each repo's plan: its phases, its sprints in the order they're worked,
its tasks, each open sprint's progress, the Deferred pile and the last five Changelog entries. Done sprints, and done
or dropped tasks, fold away under a toggle. It reads a roadmap kept in the repo in
[Canopy's plan format](plan-format.md): a Markdown file of headings and tables, `docs/roadmap.md` by default, that
you and Claude edit like any other.

![Plans for a demo repo: its phases, sprints and tasks, each item with a session running on its branch marked, and the sidebar with the lead's card and the three sessions it started](images/plans.png)

Turn it on per repo in *Settings* → the repo's page → *Plan source*: *Canopy format*, with the roadmap's path
(`docs/roadmap.md` by default). When a repo you add already has a roadmap in the format, Canopy offers to turn it on,
there and in the repo's tab in *Plans*. Nothing is read while it's off.

Every repo has a tab. One with no plan says so; when nothing is at `docs/roadmap.md`, it offers *Start a plan*, which
opens a session in the repo's folder with `/canopy:plan-init` typed, never sent. Press Enter and Claude reads what the
repo has (its README, docs, package files, TODO notes, history and, when `gh` or `glab` is logged in, its open
issues), then offers a design interview first: a few rounds of questions on where the project is going, written up as
a brief (in `docs/research/briefs/` unless the repo keeps its briefs elsewhere) that the plan is drafted from. It
recommends the interview when the repo has little to plan from, such as a README and nothing else. Either way it
proposes phases and a first set of tasks, asks a few questions, and writes the roadmap once you say yes. It commits
nothing. The skill comes with the [workflow plugin](#the-workflow-plugin): with it off for the repo, *Start a plan*
offers to turn it on first. Once the roadmap is written, the tab offers to turn its *Plan source* on, and then
shows the plan.

The view shows the plan as the repo's default branch has it, with each open branch's changes over it: a row a branch
changed, added or deleted shows as that branch has it, with a purple edge and a tag naming the branch (`~` changed,
`+` added, `−` deleted and struck through). Open branches are the folders Canopy knows (the repo's and the worktrees
you added), read as they are on disk, and the local branches not yet merged into the default branch, read from git.
An edit in a known folder shows within a couple of seconds; a commit elsewhere, within 10 s while Canopy has focus.
Nothing is fetched. A session running on a sprint's or a task's branch is marked on its row.

Sprints are listed in the Execution queue's order, the done ones folded under a toggle. A sprint numbered under
another, such as `2.4.1` under `2.4`, sits right under it, indented a step per level
([plan format](plan-format.md#sprints)). A done sprint with an open one under it stays in place, dimmed, so the open
one still shows beside its parent.

A row Canopy can't read is listed at the top with its file and line; the rest of the plan still shows. The view only
reads: change the plan by editing the file, or ask a session to.

### Several plans in a repo

A repo can keep more than one roadmap, a product's and an operations one, say. With *Plan source* on, the repo's page
lists *Other plans*: each with its file and a **key**, a short lowercase name such as `ops` (never `t` and digits).
Canopy offers every roadmap in the format it finds, with a key from its folder's name that you can change before
*Add it*; *Add a plan* takes a path and key by hand, up to 9 more. *Look for plans in* sets where Canopy looks for
them: the whole repo, `docs/` only, or a folder you pick inside the repo.

In *Plans*, a repo with several plans has a row of tabs under its own, one per plan, named by its file with the key
beside it; the one you chose stays chosen. Each plan shows as a one-plan repo's does, its ids bare as its file writes
them (`1.2`, `T1-3`). Elsewhere, an item of a keyed plan is named with its key: `ops-1.2`, `ops-T1-3`. Its branches
carry the key too, `sprint-ops-1.2-<slug>` and `task-ops-t1-3-<slug>`, so the two plans' `1.2` never share a branch.
A branch named for a keyed item shows over that plan only, one named for a bare id over the first plan only, and any
other branch over every plan it changed. A sprint's `depends_on` names items of its own plan. The details are in the
[plan format](plan-format.md#several-plans).

### Issues

For a repo on GitHub or GitLab, *Plans* can list its open issues below the plan: each with its number, title, labels,
assignee and age, a filter above them, and a click to open one in your browser. Turn it on per repo in *Settings* →
the repo's page → *Issues*, or from the offer *Plans* shows for a repo whose `origin` is on github.com or gitlab.com.
It needs the repo's plan source on. Nothing is read for a repo while *Issues* is off.

Canopy reads them with your own [`gh`](https://cli.github.com) (GitHub) or
[`glab`](https://gitlab.com/gitlab-org/cli) (GitLab, including a self-hosted one you've logged in to), with their
login: it never asks for or keeps a token. It reads when *Plans* opens, when you come back to the window, every 5
minutes while *Plans* shows, and when you click *Refresh*. If the CLI isn't installed or isn't logged in to the
repo's host, the section says so and shows the command that fixes it; offline, the last list stays, with the time it
was read. Titles show as written, never as formatting: anyone can open an issue in a public repo.

The plan and the issues point at each other. A task names an issue in its `Source` cell (`#12`) and a sprint in its
file's `issues:` ([plan format](plan-format.md#issues)): their rows show the issue's state, open or closed, and an
issue the plan names shows where (`→ T2-7`). On an issue it doesn't name yet, *Add to plan* (on hover) opens a
session in the repo's folder with `/canopy:task add #<n>` typed (with the [workflow plugin](#the-workflow-plugin) on),
`/task add #<n>` (a repo with its own `task` command), or the issue's title and link; it's typed, never sent. In a
repo with [several plans](#several-plans-in-a-repo), the step asks which plan it goes in.

### Starting from the plan

A sprint or task that's planned, in progress or on hold shows *Start* when you hover its row. *Start* opens a
session for it in a new worktree on its branch: a sprint's `branch` from the plan, or for a task
`task-t<phase>-<n>-<words from its text>` (an existing local branch starting `task-t<phase>-<n>-` is used instead).
Once Claude is ready for input, Canopy types the item's prompt: `/sprint-start <id>` for a sprint
(`/canopy:sprint-start <id>` when the repo has the [workflow plugin](#the-workflow-plugin) on), `Work on <id>: <its
text>` for a task. It types the prompt but never sends it: read it, change it if you like, and press Enter yourself.
If Claude first asks whether you trust the folder, nothing is typed until you answer; answer *No, exit* and nothing
is typed at all. The session is named after its repo and item, `<repo>-<id>` (for example `weather-cli-2.2`, shown
in Claude's `/status`), and keeps that name when it's reopened. A keyed plan's item starts the same way with its keyed
id: branch `sprint-ops-1.2-<slug>`, folder `<repo>-ops-1.2`, `/canopy:sprint-start ops-1.2` typed, session
`<repo>-ops-1.2`.

Right-click a row for every place it can start:

- **In the worktree already on its branch**, when one is: the default then, as no second folder can have that branch.
- **In a new worktree**, with the branch and folder name filled in and editable. A branch that already exists is
  checked out in it, not made again.
- **In the repo's own folder**, on whatever it has checked out.

Where *Start* goes without asking is set in *Settings* → *General* → *Plans*, for sprints and tasks apart, and can be
set again on a repo's page. A row with a session running on its branch, or one you started from it, shows *Show
session* instead, which takes you to it.

### The setup script

A new worktree has none of the repo's untracked files. Canopy copies the repo folder's top-level `.env*` files into
each worktree it makes, before anything runs there, each only where git ignores it and with its mode kept, so a session
can change its worktree's copy without changing yours. Your local Claude Code settings for the repo
(`.claude/settings.local.json`, such as its permissions) aren't copied: Claude Code reads the repo folder's from a
worktree, and saves a *don't ask again* answer there, so every worktree of the repo shares them. When a worktree is
removed, a copy that changed there is named in the ask, by path, for you to decide; Canopy never shows what's in it. A
copy of the local settings that an older Canopy made goes with the worktree when your repo folder's file only gained
rules since. Canopy then checks that the new worktree is clean and on its branch. Anything else, such as `node_modules`, is for a
script of the repo's own that gets a new worktree ready: *Settings* → the repo's page → *Setup script*, with its path
in the repo (`.canopy/setup.sh` by default). It must be an executable file with a `#!` line (`chmod +x`).

Once it's on, every worktree Canopy makes, whether from *Plans*, the *New session* dialog, a session's request or a
repo set to *always*, gets a *Setup* tab in its shell panel that runs the script while Claude starts beside it. The
script runs directly, not through a shell, in the new worktree, and `CANOPY_REPO_PATH` holds the repo's own folder.
The copy that runs is the one in the repo's own folder. Worktrees Canopy only found, or that you added, never run it.

The tab stays out of the way: the panel doesn't open for it, and the session's card shows *⚙ setting up* while it
runs (hover for the script; click to watch it). When the script passes, the tab and the mark go. When it fails, or
can't start, the panel opens on the *Setup* tab, which shows its output and exit code, and the card shows *⚠ setup
failed* until you close the tab.

**Canopy runs only the version you trusted.** It keeps the script's text as it was when you turned it on. When the
file holds anything else, say a change pulled from a contributor, the *Setup* tab runs nothing: it opens on the
change from your version, in a diff, and the card shows *⚠ setup changed*. Pick *Run once* to run it in this
worktree only, *Trust this version* to keep it as your version and run it, or *Skip* to run nothing there. A file
that changes again while it's shown asks again, with the new change. One *Trust this version* also runs every other
*Setup* tab of that repo waiting on the same text, such as the worktrees of one batch; *Run once* and *Skip* answer
only their own tab.

The repo's page in *Settings* shows the same, under *Setup script*: *Trusted*, or *Changed since you trusted it* with
the change and *Trust this version*, so you can trust a change before any worktree asks. A trust there runs nothing,
answers the *Setup* tabs waiting on that text, and is refused, showing the new change, when the file changed again
since the page read it. A script turned on before Canopy kept your version shows *Not yet trusted*, all of it new; a
file that can't be run or shown says why, with nothing to trust.

Beyond those links, Canopy copies nothing; the script does what you write in it. For example:

```sh
#!/bin/sh
set -e
# Another ignored file from the repo's own folder, linked as Canopy links .env files.
[ -e "$CANOPY_REPO_PATH/.npmrc" ] && ln -sf "$CANOPY_REPO_PATH/.npmrc" .
pnpm install
```

## The workflow plugin

Canopy ships a Claude Code plugin with skills that keep a plan in [its format](plan-format.md): `/canopy:plan-init`
(a first roadmap for a repo with none, from what the repo has), `/canopy:task` (add, update, finish or list tasks), `/canopy:record` (an event written into the plan once),
`/canopy:sprint-plan`, `/canopy:sprint-start`, `/canopy:sprint-resume`, `/canopy:sprint-close`, `/canopy:interview` (a
design interview before decision-dense work), `/canopy:commit-message`, `/canopy:worktree` (parallel sessions in
worktrees), `/canopy:plan-batch` (a proposed next batch, read-only) and `/canopy:batch` (a
[lead's batch](#a-leads-batch-merged-as-a-train)). They edit the roadmap and sprint
files so the *Plans* view keeps reading them.

Turn it on per repo in *Settings* → the repo's page → *Workflow plugin*. The repo's sessions started or reopened from
then on load it with `claude --plugin-dir`, for that session only; sessions already running keep what they started
with. Nothing is written to the repo or to your Claude Code settings, and your own plugins and MCP servers still
load.

**Type the `canopy:` prefix**, as in `/canopy:sprint-start 2.4`. A repo with its own command of the same name keeps
it: a bare `/sprint-start` runs the repo's command, and `/canopy:sprint-start` the plugin's. Without such a command,
the bare name reaches the plugin too.

The skills keep the workflow; your repo keeps its own rules. Each skill reads your `CLAUDE.md`, `AGENTS.md` or
`CONTRIBUTING.md` for how the repo is tested, how its commits are written and who may push. When a rule it needs
isn't there, it suggests one, asks once, and offers to write the answer into `CLAUDE.md`. The plugin's
[README](../plugin/README.md) has the details.

## Usage

Each session shows how full its context window is on its card and in the pane's header, and its estimated cost so far
in the header. The % is of Claude Code's auto-compact window, and the tick on the bar is where the session compacts
on its own (summarises its conversation to free room), about 33k tokens short of the window. The bar turns yellow
most of the way to the tick and red just before it. The bottom of the sidebar shows your plan's 5-hour and weekly limits and when they reset. These come from
Claude Code's status line, which Canopy passes to each session after your own: your own status line still shows in
the terminal. They appear after a session's first reply, and the plan's limits only on plans that have them.

### Over time

**Usage**, above *Settings* in the sidebar, opens a view of what your sessions cost and how their time went, over the
last 7, 30 or 90 days, or everything recorded:

![The Usage view: spend per day, session time per day by light, and totals per repo and per session](images/usage.png)

- **Spend** is Claude Code's own estimate at list price, the same as each session's cost, not what a subscription
  bills. Canopy adds what each session spends while it runs: `/clear`, `/resume` and reopening don't count anything
  twice, and what a conversation cost before Canopy saw it isn't counted.
- **Session time** is how long each session spent in each light while Canopy ran: working, in the background,
  needing you, and idle (finished or seen). Time while Canopy is closed or the machine sleeps isn't counted.
- Totals **per repo** and **per session** follow the charts. Hover over a day's bar for its numbers.
- **Canopy**, under the repos, is [Canopy's own session](#canopys-own-session): it belongs to no repo, so it's a line
  of its own, counted in each day's total but in no repo's, and in no repo's spend figure.

It's kept in `usage.json` in Canopy's app data folder, on your machine only. Deleting the file (with Canopy quit)
starts it afresh.

## Activity

**Activity**, below *Usage* in the sidebar, lists what happened in every session, newest first, a day at a time:

- **Each turn** is a block: when it started, the session, your prompt's first line, the first sentence of Claude's
  reply, the tools it used and the files it edited, how long it took, what it cost and how it ended (*done*, *done,
  still running in the background*, *failed*, *stopped* by Esc, or *exited*). A turn started by a message shows it
  as *Message from @<name>*. Click a turn to see its reply and every file it edited.
- **The calls it made to Canopy** sit under it: the tool, its arguments, whether Canopy answered or refused it, and
  how long it took. Click one to see its arguments and Canopy's whole answer.
- **What the window did** shows in amber between them: a session started or ended, a lead marked, an ask you
  confirmed or declined, or one a semi-auto lead ran with no *Confirm*.
- **A spend figure passed** shows the same way, as *Spend*: the first time a day that a repo's spend today passes the
  figure on its page in *Settings*, and again that day only if you raise the figure and it's passed again. Nothing
  else happens: no session stops and no mode changes.

Filter by repo (or Canopy's own session), by session, and by kind. *Earlier* adds the day before. A session card's
menu has *Activity — its turns and calls*, which opens the view filtered to that session.

It's kept in `activity/` in Canopy's app data folder, a file a day, on your machine only, for 30 days. Prompts and
replies are kept to 200 characters; a session's last reply is kept whole until Canopy quits. Nothing in it is sent
anywhere, and sessions can't read it.

## Fly

**Fly**, above *Plans* in the sidebar, is one page for acting on what waits on you. Its count is everything that
waits; a ✓ beside it counts what a [semi-auto](#manual-semi-auto-or-full-auto) lead did while you looked elsewhere. While Fly
shows, the sidebar folds to a narrow rail of lights, one per session, grouped by repo: click a light to go to that
session, with the sidebar back at its width.

![Fly: three items waiting, under their repos; the selected permission prompt large, with what started it; its session's context on the right, and the ticker along the bottom](images/fly.png)

- **Waiting on you**, on the left: one row per item, under its repo, with its kind (*Permission*, *Question*, *Plan*,
  *Turn ended*, *Setup failed*, *Canopy asks*, *Message*), the session's name and one line of what it is. In each repo
  what blocks a session comes first, then the turns that ended, oldest first. Canopy's own session's items come before
  every repo's.
- **The selected item**, large in the middle: a permission prompt with the tool, its whole input and what Claude
  suggests allowing; a question with every option; a plan to approve, in full; a turn you started that ended (*done*,
  *running in the background* or *stopped*), with Claude's whole reply; a [setup script](#the-setup-script) that failed;
  and Canopy's own [requests](#requests-you-confirm) and held [messages](#messages-between-sessions), answered there as
  under the session. Claude's Markdown shows as headings, lists, code and tables, never as raw marks. Above it, **What
  started it**: what you asked, or who sent the message that started the turn, and the questions you answered in it.
  A text over 64 KB is cut, saying so.
- **The rail**, on the right: the selected session's plan item (a sprint's steps, ticked as its file has them, or a
  task's text and next step), its batch (each branch's state, its lead, its mode and its train) and the session's
  light, mode, branch and last line.
- **The ticker**, along the bottom: the latest lines that matter (turns that ended, messages between sessions,
  Canopy's notes to you and what you or a semi-auto lead did in the window), and *Activity →* for the rest.
- **The overview**, when nothing waits on you or you press `v`: every session by repo, with its light, its
  plan item's progress, its last reply's last line and its context and pull request badges, and each repo's mode, spend
  and train. One session has the focus, which the arrow keys move to the nearest tile in that direction, across repos;
  a click focuses a tile, and a double click goes to its session. The focused tile pops out over its neighbours, never
  moving them: where it is, its plan item and progress, context and spend, the tool it waits on, its last reply whole,
  its plan's steps, and a waiting dialog with its buttons, which a click answers (its keys don't: a look at a tile
  answers nothing). The overview and the inbox share the focus: `v` and `i` keep it on the same session.
- **Canopy's session**, a drawer on the right that opens on *Canopy's session* or `c`:
  [Canopy's own session](#canopys-own-session)'s last reply and *Open*.

**Answer it in Fly.** Under Claude's dialog, its answers (sprint 7.2):

- a **permission prompt**: *Allow*, *Deny*, and each rule Claude suggests, worded as *Allow, and don't ask again this
  session: …*. A rule lasts for that session only and is never written to a settings file;
- a **question**: its options (several, when it takes several) and a box for your own words, sent together with
  *Answer*;
- a **plan**: *Approve*, *Approve, and accept edits* (the session then accepts edits without asking), or a few words
  of what to change and *Keep planning*, which sends Claude back to plan with them;
- a **turn that ended**: a box for your next prompt. Enter sends it, Shift+Enter starts a new line, and it holds at
  most 8 KB. Canopy types it into the session and checks that it went; if it didn't, the card says so and the text
  waits in the session's input box.

An answer goes only to the request you saw: if it was answered in the terminal first, or the session moved on, Fly
says so and sends nothing. What you type in a box stays there when you switch to another item and back. While Claude
waits for an answer from Fly, Fly's header counts the waiting dialogs and how long the oldest has waited. The
terminal's other choices, such as *Yes, and use auto mode*, are under *Open*.

*Open* takes you to the session's *Claude* tab (or *Setup*), where you can answer any prompt. *Mark seen*, on a turn that
ended, drops it as a look at the session would. *Not yet* moves an item to **Later**, folded under the queue, and
*Back to the queue* returns it; an item in *Later* comes back on its own when its session does something new: it
needs you again, a turn ends, or it makes a task. A turn's item goes once you look at the session; a turn a message, a
background task or a subagent started makes none. Selecting an item marks nothing seen.

**The HUD.** `Enter`, in the overview or the inbox, puts the focused session in the middle of a 5 × 5 grid, the
other sessions around it in the overview's order (the nearest 16 when there are more). The middle shows its last three
turns (what you asked, the tools it called, Claude's reply), its plan's steps and a waiting dialog, whose keys answer
there. ←/→ put the previous or next session in the middle, ↑/↓ the previous or next repo's first; a click on one
around it does the same. Putting a session in the middle is a look at it: a turn that ended there is marked seen.

![The HUD: the session waiting on a permission in the middle, its dialog with its keys; the other sessions around it](images/fly-hud.png)

`t` brings the session's own terminal into the middle, to type in as in its pane; Esc there goes to Claude, and **⌘Esc**
gives the terminal back. While Claude writes, a terminal's move can drop a line or two from the screen, as resizing the
window does; the session's transcript keeps every line.

Each Esc goes up one level: the HUD back to where you opened it, on the same session; the overview or the inbox to
the session and tab you opened Fly from, its terminal as you left it. Fly opens again on the view and the session it
was left on, never in the HUD.

Every action has a key, shown beside it, and none works while you type in a text field:

| Key | Does |
|---|---|
| `j` / `k` or ↓ / ↑ | the next or previous item |
| ←↑→↓ | in the overview, the focus to the nearest session that way; in the HUD, the next or previous session (←/→) or repo (↑/↓) |
| `Enter` | the focused session in the HUD |
| `t` | in the HUD, the session's terminal; ⌘Esc gives it back |
| `o` | *Open*; in the overview or the HUD, the focused session |
| `s` | *Mark seen* |
| `l` | *Not yet* |
| `a` / `d` | *Allow* / *Deny* a permission; *Answer* a question; *Approve* a plan |
| `1`–`9` | the rule Claude suggests, or a question's option |
| `e` / `p` | *Approve, and accept edits* / type what to change in a plan |
| `r` | type a prompt on a turn that ended |
| `v` / `i` | the overview / the inbox |
| `c` | Canopy's session |
| Esc | closes Canopy's session, then the HUD, then Fly |

*Show the repo* narrows the inbox, the overview and the ticker to one repo; Canopy's own lines show under every repo.
Esc or *Close Fly* goes back to the session you were in.

## Open in your editor

*Open in…* in the pane's header opens the session's folder in your editor: VS Code, Cursor, Zed, or a command you
give, chosen in *Settings → General*.

## Settings

![Settings, on its General page](images/settings.png)

⌘, or *Settings* at the bottom of the sidebar. Changes are saved as you make them; Esc closes Settings.

- **General**: where a second session runs in a repo you add from now on, which branch new worktrees start from, the
  editor *Open in…* uses, and where a sprint's or a task's *Start* puts its session ([Plans](#starting-from-the-plan)).
- **Terminal**: the font, font size and scrollback of Claude's terminal and the shells, and the editor's font size.
- **Claude**: which `claude` runs (the one on your PATH, or a path you give) and extra arguments for it, such as
  `--model`. These apply to sessions started or reopened from then on. Arguments that would stop Canopy following the
  session are refused with the reason: for example `--bare`, which skips Canopy's hooks, or `--resume`, which Canopy
  passes itself.
  - **Task tools**: *On for Canopy's sessions* (the default) starts them with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`, so
    Claude keeps a task list, and a new task brings a [Fly](#fly) item back from *Later*. *Use when present* sets
    nothing. Either way a value already in your own environment is passed through as it is, `0` included.
  - **Canopy's session → Ask with options**: on by default. [Canopy's own session](#canopys-own-session) belongs to
    no repo, so this is its own: it gets the same line as a repo's sessions with their *Ask with options* (below), from
    its next start.
- **A page per repo**: where its second session runs, whether worktrees made outside Canopy are shown greyed,
  added at once, or not shown, its
  [setup script](#the-setup-script), its [plan source](#plans), whether its sessions load the
  [workflow plugin](#the-workflow-plugin), whether *Plans* shows its [issues](#issues), and where its sprints and
  tasks start, if not as in *General*.
  - **Sessions → Permission mode**: the Claude Code permission mode the repo's sessions start or reopen in, passed as
    `--permission-mode`: *Your default* (none passed, so your own Claude Code default), *Manual*, *Accept edits* or
    *Auto*. It wins over a `--permission-mode` in *Claude*'s extra arguments, and applies to sessions started or
    reopened from then on. Canopy's own session belongs to no repo and starts in your default.
  - **Sessions → Ask with options**: on by default. The repo's sessions get one line added to Claude's system prompt
    with `--append-system-prompt`, so a question with a few answers (a yes or no, a pick, an OK to commit or merge)
    comes as Claude Code's question, the recommended option first, which [Fly](#fly) answers with a key; an open
    question stays in text. An `--append-system-prompt` of your own in *Claude*'s extra arguments is kept, after
    Canopy's line. Off, nothing is added. It applies to sessions started or reopened from then on; nothing is written
    to the repo.
  - **Sessions → Spend figure a day**: dollars a day. When the repo's spend today passes it, *Activity* logs it once
    ([Activity](#activity)); nothing else changes. Empty for none.

Settings never change your Claude Code settings.

## Quitting and reopening

Quitting while a session is *working* or *needs you* asks first. Sessions end when Canopy quits; a turn in progress
is lost.

The next time Canopy starts, a bar says how many sessions were open, with *Reopen all* and *Dismiss*. Reopening runs
`claude --resume` in each session's own folder, so the conversation goes on where it was. Sessions that had ended
before you quit stay in the list as *closed*; each can be reopened from its card. Nothing reopens without a click,
except [Canopy's own session](#canopys-own-session).

A session whose folder is gone (a removed worktree, say) shows *folder gone* and isn't reopened anywhere else.

## Sessions can ask Canopy

Every session Canopy starts can ask Canopy what's going on, through a small MCP server named `canopy` that Canopy
passes to it. Ask Claude *"which other sessions are running, and on which branches?"* or *"what's left in the other
repo's plan?"*, and it answers from Canopy's own view:

- **sessions:** every session Canopy runs, in any repo: its name, repo, folder, branch, plan item, light and pull
  request, with the asking session marked;
- **repos:** the repos Canopy knows, and whether each has a plan (and its [other plans](#several-plans-in-a-repo),
  with their keys);
- **plan:** any known repo's plan, the rows its *Plans* view shows: its first, or another by its key;
- **message:** a message to another session, below;
- **batch**, **gate**, **merge_after** and **train:** a repo's merge order and a lead's train, below;
- **start_session**, **remove_worktree** and **end_session:** requests you confirm, below;
- **show** and **rename_session:** a link for you to look at, and the session's own name, below.

Only sessions Canopy started can reach the server: each one proves who it is with a secret Canopy gives it at launch.
Your own MCP servers and plugins load beside it, and nothing is written to your settings.

### Requests you confirm

A session can ask Canopy to start a session, remove a worktree or end a session: *"start a session on a new branch
for the docs fix"*, *"T2-3 merged: remove its worktree"*. Nothing happens until you say so, whatever Claude's
permission mode. The request docks under the asking session's *Claude* tab, in a frame labelled *CANOPY*, which
pushes its terminal down: Canopy's own words, never text the session printed. It says which session asks, in which
repo, and exactly what would happen, with *Confirm* and *Decline*; a folder is named by its name and where it sits
from your home folder, and the finer points fold behind *Details*. The asking session's card shows a red dot after its
name (hover over it for *asks you*; click it to go to the ask) and its *Claude* tab a red dot too. While you're looking elsewhere (another session, another tab, or *Plans*, *Usage* or
*Settings*), the count on [Fly](#fly)'s button in the sidebar includes it, and its card in Fly's queue
has *Open*, which takes you to it. Several from one
session wait their turn, *1 of N*. The asking session hears the outcome as a message from Canopy, a decline too.

- **start_session:** in a repo's own folder, in a new worktree on a new branch from `origin/main` (or the repo's
  default branch) as your last `git fetch` left it, or in an existing worktree. A new worktree on a plan item's branch
  is named as *Start* names it (`<repo>-t2-3`, `<repo>-2.2`); any other is `<repo>-<branch>`. Its first command is
  Claude's own prompt when it starts, so the session gets to work with no key typed and no Enter from you. With a
  [setup script](#the-setup-script), Claude starts once the script has passed: until then its tab says it waits. If
  the script fails, Claude starts with no prompt, the command is typed and not sent, and the asking session (or the
  repo's lead) hears so from Canopy. A first command of one bare word is refused, since `claude` could read it as a
  command of its own. When `origin` already has the new branch's name, as your last fetch left it, the request says
  so. If that copy is merged, an *Also delete its copy on origin* box, off, lets your own `git push --delete` remove
  it (only if no one pushed to it since), and the session starts on the plan's name. Otherwise the session starts on
  the next free name, `<branch>-2`, which *Plans* still shows on its item.
- **remove_worktree:** only a worktree that's safe to remove: nothing uncommitted or untracked (nor a tracked file's
  edit hidden from `git status` with `git update-index --skip-worktree` or `--assume-unchanged`), its branch merged
  (its last commit in `origin/main`, or, with the repo's [*Issues*](#issues) on, a merged pull request at that commit,
  found with your `gh` or `glab`), and no ignored files beyond rebuildable ones such as `node_modules` or build output,
  or copies the main folder holds the same.
  Anything else is refused with the reason, for you to deal with. On *Confirm*, Canopy ends the sessions running
  there, checks again, and removes the worktree with `git worktree remove`, never forced. If the check finds
  something new, such as a file a session wrote as it ended, the worktree is kept, with the reason, and the sessions
  stay ended. The branch is kept unless you tick
  *Also delete the branch*, which deletes it only if its last commit is in `origin/main` and nothing moved it since
  the check; a branch merged by a squashed pull request is kept. Its copy on `origin` is kept too, unless you tick
  *Also delete its copy on origin*, offered when the last fetch left that copy at a merged commit: Canopy then runs
  your own `git push --delete`, which deletes it only if no one pushed to it since. GitHub's *Automatically delete
  head branches* setting does the same on GitHub's side, if you'd rather turn that on.
- **end_session:** the asking session or another in its repo, ended as *Stop* ends it. Its conversation can be
  reopened.
- **start_sessions, remove_worktrees, end_sessions:** up to 12 of the above in one request. It shows as one request
  with a row per session or worktree, each ticked; untick the ones you don't want, and *Confirm N of M* acts on the
  rest, each on its own, so one that fails doesn't stop the others. Every first command shows whole, in a box that
  scrolls, with its length beside it, so you can read it to the end before you confirm. A worktree's row has its own *Also delete the branch* and *Also delete its copy on origin* boxes. The asking
  session hears what happened to each row.

### Links and names

A session can point you at something with `show`: a file at a line, a changed file's diff, or a sprint or task in
the plan (a keyed plan's by its keyed id, `ops-1.2`, which opens that plan's tab). It appears in the session's *Messages* tab with a note, as a message to you, and its card shows *✉ N new*;
click the link to open it in the session's *Files* or *Changes*, or in *Plans*. Nothing opens until you click.

A session can name itself with `rename_session`: up to 40 letters, digits, spaces and a few marks, and not a name
another running session in its repo has. Its card, messages and other sessions use the name at once; Claude Code's
own name for it changes when you next reopen it.

### Messages between sessions

A session can tell another what it found: *"tell the session on the forecast branch that the API now returns
`tempC`"*. Claude sends it with Canopy's `message` tool, to a session by the name on its card (*Session 2*
for one with no name of its own) or by its label, and Canopy decides what happens to it:

- **To a session of the same repo:** delivered at once. The receiver starts a turn with it, marked as from another
  session, never from you, with the sender's name and the address to answer to.
- **From another repo:** held. It docks under the receiver's *Claude* tab, as a request does, with who sent it, to
  whom, and the full text, and *Deliver* and *Decline*; nothing reaches the receiver before *Deliver*. For a session
  that isn't running, *Deliver* keeps it for when you reopen it.
- **To a closed session:** it waits. Its card shows *N waiting*, and when you reopen it the messages dock under it,
  each ticked: *Deliver N* sends the ticked ones and declines the rest.
- **While the receiver waits on a permission prompt or a question,** Claude Code keeps the message until you answer:
  a message never answers a prompt.
- **To or from [Canopy's own session](#canopys-own-session):** delivered at once, whatever the repo.
- **Two sessions that keep waking each other:** once they have woken each other 3 times with no turn of yours in
  either, the next message between them is held for your *Deliver*, saying so. A prompt of yours in either, or the
  *Deliver*, starts the count again.

Canopy's own notices (a batch's *clear to merge*, a request's outcome) come signed *the Canopy app*; no one can answer
them.

A card shows *✉ N new* under its name until you look at the session. Each repo has a log of every message to or
from its sessions, from the ✉ on its row, and a session's *Messages* tab shows its own, what it sent on the right;
both read as a chat, newest at the bottom, kept for 30 days on your machine only. Claude Code's own `SendMessage` is turned off in the sessions Canopy starts, so every message goes
through Canopy.

### The merge order

When several sprints or tasks run at once, each on its own `sprint-…` or `task-…` branch in a worktree, Canopy keeps
the order they merge in. A repo needs an `origin` for it. It works the order out as the work goes:

- **A branch is clear to merge** when its gate passed on its latest commit, the branches it waits on have merged,
  and the latest `origin/main` is in it. One branch is clear at a time.
- **What a branch waits on:** the sprints its sprint file names in `depends_on:`, and any branch its session said it
  merges after (a shared file, an overlap). Its session tells Canopy with the `merge_after` tool, and reports its gate
  with `gate`; the workflow's start and close steps do both.
- **How a merge is seen:** Canopy reads `origin` as your last `git fetch` left it, and fetches nothing itself. The
  close steps fetch straight after the merge, and Canopy sees it within 10 s. A branch merged with *Squash* or
  *Rebase* isn't seen as merged.

Each worktree's title row in the sidebar shows a chip with the branch's place and state: `1 · clear`,
`2 · needs main`, `3 · waits`, `gating`, `held` or `merged`; its tooltip says why. Right-click the title row to
**Hold** a branch (it won't be clear until you release it) or **Put ahead** one (it's clear first once it's ready). A
session whose branch waits shows it on its card's second line: *waits on 2.2 to merge*, or *needs main*.

Canopy tells the sessions concerned with a message from Canopy in the repo's log:

- **clear:** the branch whose turn it is, once, with why. It still asks you to confirm the merge: Canopy never merges.
- **merged:** every other open branch, when one merges, saying whether its gate still counts.
- **ended:** the branches waiting on one whose session ended before it merged.
- **main moved:** every open branch `origin/main` moved under when it moved with no branch of the batch merged (a
  commit straight to `main`, such as a roadmap edit), once per commit, saying whether its gate still counts.

**Who owns a file.** A sprint file's `touches:` lists the files and folders the sprint changes. When a session is
about to edit a file that another open sprint branch's `touches` lists, and its own sprint's doesn't, Canopy tells it
at once which branch has it and that branch's session, so it can send that session a message if its change matters
there. It's told once per file and branch, and the edit goes ahead: Canopy warns, it never blocks. Canopy sees edits made with Claude's own *Edit*, *Write* and *NotebookEdit* tools; a
file changed by a command (`sed`, a script) isn't seen. A task's branch has no `touches`, so it owns nothing, though
it's warned like any other. The repo's *Plan source* must be on, on its page in Settings.

### A lead's batch, merged as a train

A **lead** is a session that runs a batch of sprints and tasks for you: it plans them, starts them all with one
request, watches them, and gets them merged (the workflow plugin's `/canopy:batch` holds its steps). A repo has at
most one.

- **Who is the lead:** the session that asks Canopy to start sessions for plan items, when the repo has none yet.
  Each branch it starts that way joins its batch. You can also right-click a running session's card and choose
  *Make this the repo's lead*, and clear it from the same menu or under the repo in *Settings*. Its card shows
  *📣 Lead of this repo's batch*. Canopy keeps the lead while its session is running or saved, except that a closed
  lead with nothing of its batch left to merge gives way to the next session that starts plan items. A start that
  joins no batch says why in its outcome, and the lead can ask to add an open branch to its batch later (`train`
  `adopt`). That waits for your *Confirm* like a start, and shows the branch, the boundary the lead wrote for it and
  its place in the train; once you confirm, its session gets that boundary and Canopy's rules for a worker. A session
  that becomes the lead is told so, and any session reads who leads from `batch`.
- **The train:** once every branch of the batch is ready (its check passed on its pushed commit), Canopy merges
  them, in order, into one local commit of the latest `origin/main`, without touching any folder or branch. It keeps
  that commit as `refs/canopy/train/main` in your repo. The lead's own `plan-…` branch, with the batch's roadmap
  rows, rides last: the one its session is on, or one it cut in a worktree of its own and named to Canopy, so the
  lead can stay in the repo's own folder. The lead runs the repo's gate once, on that commit. When it passes, the lead asks you once to
  merge the pull requests in the train's order. After the last one, Canopy checks that `origin/main` is exactly what
  was tested.
- **A conflict** while building: Canopy tells the later branch's session which branch to merge in, keeping both
  sides, and builds again once that session says it's ready. Canopy resolves nothing itself.
- **A failed gate:** the lead takes out the branch at fault, finding it by halves when the failure doesn't name it,
  and the rest merge.
- **The chips** show a branch's place in the train and the train's state: `2 · ready`, `2 · built`, `2 · gating`,
  `2 · clear`, `2 · conflict`, `2 · stopped` or `2 · failed`. Right-click the title row for the train's commit and order, or to
  **Hold** the branch out of it.
- **Notices** go to the session that must act: a branch's session hears only about its own conflict or drop, or a
  branch it waits on ending; the lead hears the batch's own events (the train built, its gate, and once its last
  branch merged, the tree check). Each is one short line. Sessions the lead itself ended tell no one; a branch
  outside the train hears once, after its last merge, that `main` moved, and only if it has commits of its own. A
  branch deleted with no session running on it leaves the batch.

Branches the lead didn't start keep the merge order above, one at a time.

### Manual, semi-auto or full-auto

Each batch has a mode, which you choose when you confirm its start. The ask that starts a batch has *This batch's
mode* in a band above *Confirm*, a menu of the three, with a table of what each lets the lead do with no *Confirm*:

- **Manual:** every request the lead makes waits for your *Confirm*, as above.
- **Semi-auto** (the band amber): the lead's requests about its own batch run with no *Confirm*: removing its merged
  worktrees, with their branches deleted here and on `origin`; ending the batch's sessions; starting a worker again in
  its own worktree; and adding an open branch to the batch. A new item's start, the merge and any other session's
  request still wait for you.
- **Full-auto** (the band orchid): semi-auto, and the lead also merges its passed train with no question, and
  proposes answers to its workers' dialogs for you to accept or override.

Each request that ran shows as a *done* line, with no buttons, where the lead's requests dock (the last three, each
for a minute), and as a line in the repo's *Messages*, marked *Semi-auto, no Confirm*. One that ran while you were
looking elsewhere puts a ✓ and its count on [Fly](#fly)'s button, until you open Fly or the session; Fly's ticker
lists it, *by the lead*. While a batch is semi-auto its repo row has an amber `semi-auto` chip, and an orchid
`full-auto` one while it is full-auto: click it for *Manual for this batch*. *N batches in auto · All to manual*,
under *Add repository…*, sets every batch, every repo's own mode and the default to manual at once; a request that
arrives after the click waits. The mode ends with its batch, or when its lead goes, and the next start asks again.

The menu starts from the repo's own mode, set on its page in *Settings*, else from *General* → *Batches* (*Manual*
until you change it). Neither does anything on its own.

**The full-auto merge.** Once the train passed, the lead calls Canopy's `merge`, which checks that the train and the
default branch on `origin` are as they were built, then merges each pull request in the train's order with a merge
commit, through your own `gh` or `glab`, marking a draft ready first and running `git fetch origin` after each. It
needs the repo's [Issues](#issues) setting on. The first failure stops it, and the lead tells you which branch and
why; a switch to manual stops it before the next one. After the last, Canopy compares the default branch's tree
with the train's, as for a merge you made.

**Proposals, in shadow.** When a worker in a full-auto batch waits on a permission prompt or a question, Canopy
first checks the request against fixed rules (files inside the worker's own worktree; a command that reaches no
network, destroys nothing and names no path outside it; any question). Inside them, the lead is sent the request and
proposes an answer: on the card in Fly, the proposed button gets a gold ring and a *lead* badge, with the lead's
reason under it, or *Session 1 left this to you.* when it passed. Outside them (a push, a path outside the worktree,
a web fetch, an MCP tool, a plan to approve), the lead is told nothing and the card says *Outside the lead's limit*.
**You still answer every card**: a proposal answers nothing. *◌ with Session 1* means the lead hasn't proposed yet.

**The shadow count.** Each card you answer in Fly that carried a proposal is counted for its repo: *matched* when you
chose the same, else *overridden*; a pass, and a dialog answered in the terminal, are counted apart. Fly's rail shows
the selected card's repo's share matched and its proposals of 50, and the repo's page in *Settings* the whole count
against four tests: at least 50 proposals, the first at least 14 days ago, at least 95% matched, and none outside the
rules. When all four are met it says the repo is ready for real answering, a later version's step; it changes
nothing. The count is kept in Canopy's data, `shadow.json`, with no text of the requests.

## What Canopy never does

- **Change your Claude Code settings.** `~/.claude/settings.json` is never written. Canopy passes its hooks and status
  line to each session it starts, with `--settings`, its [session API](#sessions-can-ask-canopy) with `--mcp-config`,
  and its workflow plugin, when a repo turns it on, with `--plugin-dir`; sessions you start elsewhere are untouched.
- **Send anything anywhere.** No telemetry, no network calls of its own, not even a `git fetch` but a full-auto batch's merge's. Only
  your own `gh` or `glab` reaches your repo's host, for a repo's [issues](#issues) once you turn them on, to see
  whether a branch's pull request merged when a session asks to remove its worktree, and for a
  [full-auto](#manual-semi-auto-or-full-auto) batch's merge; and your own `git push --delete`, when
  you tick the deletion of a removed worktree's branch on `origin`, or of a merged copy on `origin` of a branch a
  session asks to start.
- **Change your repo behind your back.** *Changes* only reads. The git that Canopy runs itself only reads, apart
  from creating a worktree and its branch (with copies of the repo folder's ignored `.env*` files), or checking out an existing branch in one, and removing a merged, clean
  worktree (and its branch, and its copy on `origin`, each if you tick it), each when you ask or confirm a session's
  request. A [setup script](#the-setup-script) runs only if you turn it on for that repo, and only in the version
  you trusted, in its *Setup* tab or on the repo's page in *Settings*. A
  [lead's train](#a-leads-batch-merged-as-a-train) is one commit Canopy keeps as `refs/canopy/train/main`: no branch,
  folder or checkout changes, and it's deleted when the lead goes.
- **Destroy files.** *Files* asks before saving over a file that changed on disk, and deletes only to the Trash,
  after asking.
- **Answer Claude for you.** The folder-trust prompt, permissions and questions are yours to answer. The first
  command of a session you confirmed a request for is given to Claude as its own prompt, once the session's setup
  script has passed. Canopy types into a session only the prompt of a sprint or task you started from *Plans*, and
  that first command when the setup script failed, and it sends neither.

## Troubleshooting

**A session won't start: *Couldn't find `claude` on your PATH*.** *Settings → Claude* says *Not found on your PATH*
too, and with no repo listed, so does the first check ([Before the first repo](#repos-sessions-and-worktrees)), with
the install command. Canopy looks for `claude` on its own PATH, then on your login shell's. Check that `claude` runs in a terminal; if it does, give its full path in
*Settings → Claude* (`command -v claude` prints it).

**A light looks wrong.** Lights depend on how Claude Code reports a session's state, which can change between Claude
Code versions. Please [open an issue](https://github.com/eyalalon171/canopy/issues) with your Claude Code version
(`claude --version`), what you did in the session, and which light you saw.

**A worktree's sessions say *folder gone*.** The worktree's folder was removed or moved. Remove the rows; start a new
session where the work is now.

**Starting over.** Canopy keeps its own data in `~/Library/Application Support/Canopy/` on macOS and
`~/.config/Canopy/` on Linux: the repos you added
(`repos.json`), the sessions it can reopen (`sessions.json`), your settings (`settings.json`) and the Usage view's
records (`usage.json`). Quit Canopy before
changing anything there. Deleting the folder resets Canopy; your repos, worktrees and Claude Code's conversations are
not in it and stay as they are.

# Contributing to Canopy

Thanks for your interest. Canopy is early, so the most useful contributions right now are ideas, design feedback and
bug reports against the plan — code contributions open up as the app takes shape (see the [roadmap](docs/roadmap.md)).

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Small fixes** (typos, docs, an obvious bug): open a pull request directly.
- **Anything bigger** (a feature, a new dependency, a change to how something works): open an issue first, so we can
  agree on the approach before you spend time on it.
- **Architectural changes** are recorded as [ADRs](docs/adr/README.md). If your change reverses or amends one, say
  so in the issue.
- The [design brief](docs/research/briefs/canopy-design-brief.md) explains what Canopy is and isn't trying to be,
  and lists deferred features with the trigger that would bring each one back.

## Development setup

Requirements: macOS or Linux, Node.js (version in [`.nvmrc`](.nvmrc)), [pnpm](https://pnpm.io) pinned in
`package.json` → `packageManager`, and [Claude Code](https://code.claude.com) installed as `claude` to start
sessions. Hooks reach Canopy through `nc -U` (built into macOS; on Linux, the OpenBSD `netcat`).

If your Node is another version, a version manager that reads `.nvmrc` gives this folder its own — e.g.
[fnm](https://github.com/Schniz/fnm) (`fnm install && fnm use`, and `fnm env --use-on-cd` in your shell profile to
switch on `cd`) or [nvm](https://github.com/nvm-sh/nvm) (`nvm install`). Then `corepack enable` provides the pinned
pnpm. Node 25 and later no longer ship Corepack; without it, `npm install -g pnpm@<version in packageManager>`.
With pnpm installed and no version manager, pnpm's own download gives one shell `.nvmrc`'s Node, leaving your default
`node` and pnpm's global settings as they are (its folder's `bin` must be on `PATH` before `pnpm env use` will run):

```bash
export PNPM_HOME="${TMPDIR:-/tmp}/pnpm-node$(cat .nvmrc)" PATH="${TMPDIR:-/tmp}/pnpm-node$(cat .nvmrc)/bin:$PATH"
pnpm env use --global "$(cat .nvmrc)"
```

```bash
pnpm install    # also downloads Electron's binary (Electron 45 no longer does on install)
pnpm dev        # the app, with hot reload
pnpm check      # typecheck, lint, format check and tests — CI runs the same
pnpm ci:local   # everything CI runs: pnpm check, then the end-to-end test
```

Other scripts: `pnpm build` (to `out/`), `pnpm start` (runs the build), `pnpm dist` (the installable app, in
`dist/`), `pnpm e2e:packaged` (the end-to-end test against `dist/`'s build), `pnpm test`, `pnpm lint`, `pnpm format`
(writes formatting), `pnpm typecheck`.

`pnpm e2e` builds the app and drives its window with Playwright ([`e2e/`](e2e/)): its own temporary app data, and a
fake `claude` ([`e2e/fake-agent/claude`](e2e/fake-agent/claude)) that sends real hook payloads and resumes
conversations the way Claude Code does, so it needs no Claude login. It draws scrollbars that take space, as on a
Mac without a trackpad, whatever your own setting, so it behaves as it does on CI's Mac. Its window stays hidden, here
and on CI, so a run never takes your screen or keyboard; set `CANOPY_E2E_SHOW=1` to watch it. A development run keeps its data in
`canopy-dev` in the app data folder, apart from an installed Canopy's (`Canopy`); set `CANOPY_USER_DATA_DIR` to use
another folder. Run from a
terminal inside a development Canopy, the end-to-end test drops `ELECTRON_RENDERER_URL`, which would otherwise load
that Canopy's page instead of the build; do the same when you launch a build by hand from there.

The README's screenshots come from a script that drives the hidden built app the same way: `pnpm screenshots`
builds the app and rewrites `docs/images/`. Its Claude tab replays a screen captured
once from the real `claude` (`e2e/fake-agent/screens/`). Run it when the window's look changes, and check every
image before committing it.

CI runs `pnpm check` on Ubuntu when a pull request from a fork is opened ready for review or marked ready (not for
drafts), and on demand; pushes don't run it, so a maintainer re-runs it after you push changes to a ready pull request.
GitHub's macOS runners are scarce, so the end-to-end test runs on macOS for a pull request once a maintainer adds the
`macos-e2e` label. Run `pnpm ci:local` before marking a pull request ready. The suite runs with no retries: a test that
fails while the code is right is a bug in the test, worth an issue.

The maintainer's own pull requests, from branches of this repo, are checked on the maintainer's machine instead:
`pnpm ci:report` runs `pnpm check` and `pnpm e2e` on a Mac, in a throwaway clone of the pushed head with its own
install and a scrubbed environment, and posts the result to that commit as the `ci:local (macOS)` status, naming the
tree it checked. When only Markdown changed since the last tree that passed, it runs `pnpm check` alone. It wants
`.nvmrc`'s Node major exactly, and refuses another, printing the commands above. Posting needs write access to the
repo; `pnpm ci:report --no-post` runs the same and posts nothing. A push to `main` whose tree the gate checked runs
nothing on GitHub; any other push to `main` runs the Ubuntu check.

The code: `src/main/` is Electron's main process (windows, sessions and their PTYs, extra shells, the hook socket,
saved data), `src/preload/` the bridge that exposes `window.canopy`, `src/renderer/` the React UI, and `src/shared/`
the types both sides use. The window's colours are variables in `:root` at the top of
`src/renderer/src/styles.css`, and its tests fail on a colour named anywhere else; buttons share one style, and
`className="primary"` marks the main action of a place. Agent-specific code lives in `src/main/agents/<agent>/` behind the `AgentAdapter` interface
([ADR 0004](docs/adr/0004-agent-adapter-boundary.md)); a lint rule keeps the rest of Canopy out of those folders.
Canopy's own data follows [ADR 0008](docs/adr/0008-app-data-on-disk.md); worktrees are created as
[ADR 0009](docs/adr/0009-creating-worktrees.md) describes, and sessions are saved and reopened as
[ADR 0010](docs/adr/0010-reopening-sessions.md) describes. The *Changes* tab reads a session's folder only as
[ADR 0013](docs/adr/0013-what-the-window-may-read.md) allows (`src/main/changes.ts`; its push status and history,
`src/main/history.ts`), and shows diffs in Monaco, loaded
from the app's own files on first use ([ADR 0012](docs/adr/0012-monaco-from-the-apps-own-files.md),
`src/renderer/src/monaco.ts`). The *Files* tab reads and writes in a session's folder only as
[ADR 0014](docs/adr/0014-what-canopy-may-write.md) allows (`src/main/files.ts`): never over a file that changed on
disk without asking, and deleting only to the Trash; its end-to-end test stubs the Trash. Monaco owns the text it
edits: React state mirrors it, and pushes text in only when it comes from disk (`OpenFile.load` in
`src/renderer/src/files-view.ts`), since a render can run a keystroke behind the editor. *Settings* are kept and
checked as [ADR 0015](docs/adr/0015-settings.md) describes (`src/main/settings-store.ts`): each value is checked in
main before it's saved, nothing runs through a shell, and the flags Claude's extra arguments may not include are
listed in its adapter (`src/main/agents/claude/args.ts`). Code that runs git is tested
against real git in temporary repos (`src/main/test-git.ts`), with your own git config kept out.

`pnpm e1 …` runs the [status-detection harness](tools/e1-harness/README.md). It starts real Claude Code sessions on
your account, so it isn't part of `pnpm check`; run it when you change how Canopy reads session state, and after a
Claude Code upgrade (`pnpm e1 run`, `merge` and `checks`: its README says how).

## Pull requests

- Branch from `main`; keep a PR to one change.
- `pnpm check` must pass. Add or update tests for behaviour you change.
- Fill in the PR template: the linked issue and how you tested it.
- The maintainer merges: contributor PRs are squash-merged into one commit, so your branch's commit history doesn't
  need to be tidy.

### Commit messages

`<prefix>: <summary in imperative present tense>`, optionally followed by bullets. Prefixes:

| Prefix | For |
|---|---|
| `feat:` / `fix:` / `refactor:` / `test:` | Code |
| `docs:` | Documentation |
| `adr NNNN:` | Adding or amending an ADR |
| `roadmap:` | `docs/roadmap.md` |
| `sprint <id> open\|plan\|close\|amend:` | A sprint file itself |
| `brief:` | A design brief |
| `meta:` | How the project is run: `CLAUDE.md`, `docs/workflow.md`, `plugin/`, templates, CI, tooling config |
| `chore:` | Dependencies, lockfile, formatting-only |

The PR title becomes the commit title on `main`, so it follows the same format.

## How the maintainer works (you don't have to)

The maintainer plans work in [sprints](docs/sprints/) tracked in the roadmap, using the skills of Canopy's own
workflow plugin in [`plugin/`](plugin/) (`/canopy:interview`, `/canopy:sprint-start`, `/canopy:sprint-close`, …),
with this repo's own rules for them in [`docs/workflow.md`](docs/workflow.md). Inside Canopy, turn on the repo's
*Workflow plugin*; outside it, start Claude Code with `claude --plugin-dir plugin`. It's all in the repo for
transparency. Contributors don't need to follow it: an issue and a pull request are enough.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).

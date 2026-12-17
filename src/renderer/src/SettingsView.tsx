/**
 * Settings (sprint 2.4, P1): a view over the session pane, so every session stays as it was underneath. Pages down
 * the left: *General*, *Terminal*, *Claude*, then one per repo. Each change is saved as it's made: lists and choices
 * at once, text and numbers on Enter or when the field loses focus. Main checks every value and may refuse it; the
 * reason shows next to the field and nothing is saved.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type {
  FoundWorktrees,
  Repo,
  RepoWorktree,
  SettingKey,
  Settings,
  SettingsInfo,
  SettingValues,
  WorktreeChoice,
} from '../../shared/api';
import type { KeyedPlanPath, PlanSource } from '../../shared/plan';
import type { PlanItemRef, StartIn } from '../../shared/start';
import type { Mode, RepoMode } from '../../shared/modes'; // sprint 7.6
import { PERMISSION_MODE_CHOICES, type RepoPermissionMode } from '../../shared/project-settings'; // sprint 7.5
import { PlanSourceField } from './PlanSourceField';
// The workflow plugin (sprint 5.3)
import { IssuesField } from './IssuesField';
import { WorkflowPluginField } from './WorkflowPluginField';
import { RepoStartInFields, SetupScriptField, START_IN_CHOICES } from './RepoStartFields';
import { ShadowSettings, useShadow } from './ShadowCount'; // sprint 7.4, P6

export type SettingsPage = 'general' | 'terminal' | 'claude' | `repo:${string}`;

/** The editors before Settings hear which were found: all offered, none marked. */
const EDITOR_NAMES: SettingsInfo['editors'] = [
  { id: 'vscode', name: 'VS Code', found: true },
  { id: 'cursor', name: 'Cursor', found: true },
  { id: 'zed', name: 'Zed', found: true },
  { id: 'custom', name: 'Custom command', found: true },
];

const WORKTREE_CHOICES: readonly { value: WorktreeChoice; label: string }[] = [
  { value: 'ask', label: 'Ask each time' },
  { value: 'always', label: 'A new worktree' },
  { value: 'never', label: "The repo's own folder" },
];

/** Sprint 7.6 (P2): the modes a batch's start tick is pre-set to. */
const MODE_CHOICES: readonly { value: Mode; label: string }[] = [
  { value: 'manual', label: 'Manual' },
  { value: 'semi-auto', label: 'Semi-auto' },
  { value: 'full-auto', label: 'Full-auto' }, // sprint 7.4
];

const FOUND_CHOICES: readonly { value: FoundWorktrees; label: string }[] = [
  { value: 'show', label: 'Shown greyed, to add or dismiss' },
  { value: 'add', label: 'Added at once' },
  { value: 'hide', label: 'Not shown' },
];

interface Props {
  readonly settings: Settings;
  readonly info: SettingsInfo | undefined;
  readonly repos: readonly Repo[];
  readonly page: SettingsPage;
  readonly onPage: (page: SettingsPage) => void;
  readonly onRepoWorktrees: (repo: Repo, choice: WorktreeChoice) => void;
  /** What the repo does with worktrees found in its git (sprint 2.4, P8). */
  readonly onRepoFound: (repo: Repo, found: FoundWorktrees) => void;
  /** Whether a worktree added to the repo's sidebar gets a session (sprint 5.14, P4). */
  /** The repo's worktrees the sidebar doesn't show: dismissed, or new while it hides them. */
  readonly hidden: (repo: Repo) => readonly RepoWorktree[];
  readonly onAddWorktree: (repo: Repo, path: string) => void;
  /** Sets the repo's plan source (sprint 5.1, P4); resolves why main refused it. */
  readonly onRepoPlan: (repo: Repo, source: PlanSource) => Promise<string | undefined>;
  // Several plans (sprint 5.13)
  readonly onRepoMorePlans: (
    repo: Repo,
    plans: readonly KeyedPlanPath[],
  ) => Promise<string | undefined>;
  readonly onRepoPlanSearch: (
    repo: Repo,
    folder: string | undefined,
  ) => Promise<string | undefined>;
  /** Turns the repo's workflow plugin on or off (sprint 5.3); resolves false when main refused it. */
  readonly onRepoWorkflow: (repo: Repo, on: boolean) => Promise<boolean>;
  /** Turns a repo's *Issues* on or off (sprint 5.8); resolves false when main refused it. */
  readonly onRepoIssues: (repo: Repo, on: boolean) => Promise<boolean>;
  /** Sprint 5.2: a repo's own *start in* choice, and its setup script. */
  readonly onRepoStartIn: (repo: Repo, kind: PlanItemRef['kind'], value?: StartIn) => void;
  readonly onRepoSetupScript: (repo: Repo, path?: string) => Promise<string | undefined>;
  /** Sprint 5.12 (P3): the repo's coordinator's name, when it has one. */
  readonly coordinator: (repo: Repo) => string | undefined;
  /** Sprint 5.12 (P3): its notices go to each session concerned again. */
  readonly onClearCoordinator: (repo: Repo) => void;
  /** Sprint 7.6 (P2): the repo's own mode, or the default. */
  readonly onRepoMode: (repo: Repo, mode: RepoMode) => void;
  readonly onClose: () => void;
}

type Errors = Partial<Record<SettingKey, string>>;

export function SettingsView({
  settings,
  info,
  repos,
  page,
  onPage,
  onRepoWorktrees,
  onRepoFound,
  hidden,
  onAddWorktree,
  onRepoPlan,
  onRepoMorePlans,
  onRepoPlanSearch,
  onRepoWorkflow,
  onRepoIssues,
  onRepoStartIn,
  onRepoSetupScript,
  coordinator,
  onClearCoordinator,
  onRepoMode,
  onClose,
}: Props) {
  const [errors, setErrors] = useState<Errors>({});
  const root = useRef<HTMLDivElement>(null);
  const shadow = useShadow(); // sprint 7.4, P6: each repo's count

  useEffect(() => {
    root.current?.focus();
  }, []);

  const save = async <K extends SettingKey>(key: K, value: SettingValues[K]): Promise<boolean> => {
    const result = await window.canopy.setSetting(key, value);
    setErrors((all) => ({ ...all, [key]: result.kind === 'refused' ? result.reason : undefined }));
    return result.kind === 'saved';
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) onClose();
  };

  const repo = page.startsWith('repo:') ? repos.find((r) => `repo:${r.path}` === page) : undefined;
  const field = { settings, errors, save };

  return (
    <div
      className="settings-overlay"
      role="region"
      aria-label="Settings"
      tabIndex={-1}
      ref={root}
      onKeyDown={onKeyDown}
    >
      <nav className="settings-nav" aria-label="Settings pages">
        <NavItem page="general" current={page} onPage={onPage}>
          General
        </NavItem>
        <NavItem page="terminal" current={page} onPage={onPage}>
          Terminal
        </NavItem>
        <NavItem page="claude" current={page} onPage={onPage}>
          Claude
        </NavItem>
        {repos.length > 0 && <h3>Repositories</h3>}
        {repos.map((r) => (
          <NavItem key={r.path} page={`repo:${r.path}`} current={page} onPage={onPage}>
            {r.name}
          </NavItem>
        ))}
      </nav>
      <div className="settings-body">
        <button
          type="button"
          className="settings-close"
          aria-label="Close Settings"
          title="Close (Esc)"
          onClick={onClose}
        >
          ×
        </button>
        {info?.warning !== undefined && <p className="message">{info.warning}</p>}
        {page === 'general' && (
          <>
            <h2>General</h2>
            <p className="settings-sub">Changes are saved as you make them.</p>
            <h4>Worktrees</h4>
            <SelectField
              {...field}
              k="worktrees.newRepoChoice"
              label="Second session on a new repo"
              options={WORKTREE_CHOICES}
              help="Where a second session runs in a repo you add from now on. Each repo can change it on its own page."
            />
            <RadioField
              {...field}
              k="worktrees.base"
              label="New worktrees start from"
              options={[
                {
                  value: 'default-branch',
                  label: "The repo's default branch",
                  note: 'origin/HEAD, else main or master',
                },
                { value: 'folder-branch', label: "The branch checked out in the repo's folder" },
              ]}
            />
            <h4>Plans</h4>
            <SelectField
              {...field}
              k="plans.sprintsStartIn"
              label="Sprints start in"
              options={START_IN_CHOICES}
              help="Where Start in Plans puts a sprint's session. Right-click a row for every place."
            />
            <SelectField
              {...field}
              k="plans.tasksStartIn"
              label="Tasks start in"
              options={START_IN_CHOICES}
              help="The same for a task. Each repo can change both on its own page."
            />
            {/* Sprint 7.6 (P2): only the start tick's pre-set; each batch's start asks. */}
            <h4>Batches</h4>
            <SelectField
              {...field}
              k="modes.default"
              label="A batch's mode starts as"
              options={MODE_CHOICES}
              help="What a batch's start ask pre-sets its mode to; you choose at each start. In a semi-auto batch its lead removes merged worktrees with their branches, ends its sessions, starts a worker again and adopts a branch with no Confirm. Full-auto adds the merge of a passed train, and the lead's proposals on its workers' dialogs, which you still answer. Each repo can change it on its own page."
            />
            <h4>Open in…</h4>
            <SelectField
              {...field}
              k="editor.choice"
              label="Editor"
              options={(info?.editors ?? EDITOR_NAMES).map((e) => ({
                value: e.id,
                label: e.found ? e.name : `${e.name} (not found)`,
                disabled: !e.found && e.id !== settings.editor.choice,
              }))}
            />
            {settings.editor.choice === 'custom' && (
              <TextField
                {...field}
                k="editor.command"
                label="Command"
                placeholder="e.g. subl --new-window"
                help="A program and its arguments, run without a shell. The session's folder is added last."
              />
            )}
          </>
        )}
        {page === 'terminal' && (
          <>
            <h2>Terminal</h2>
            <p className="settings-sub">
              Claude&apos;s terminal and the shells. Open terminals change at once.
            </p>
            <TextField {...field} k="terminal.fontFamily" label="Font" />
            <NumberField {...field} k="terminal.fontSize" label="Font size" />
            <NumberField {...field} k="terminal.scrollback" label="Scrollback lines" wide />
            <h4>Editor</h4>
            <NumberField
              {...field}
              k="terminal.editorFontSize"
              label="Font size"
              help="In Changes and Files."
            />
            <CheckField
              {...field}
              k="terminal.editorWrap"
              label="Wrap long lines"
              help="In Files."
            />
          </>
        )}
        {page === 'claude' && (
          <>
            <h2>Claude</h2>
            <p className="settings-sub">
              These apply to sessions started or reopened from now on. Canopy never changes your
              Claude Code settings.
            </p>
            <TextField
              {...field}
              k="agents.claude.path"
              label="claude"
              placeholder={
                info === undefined ? '' : (info.claude.found ?? 'Not found on your PATH')
              }
              help={
                settings.agents.claude.path === ''
                  ? info === undefined
                    ? 'Looking for claude on your PATH…'
                    : info.claude.found === undefined
                      ? "claude wasn't found on your login shell's PATH. Give its full path."
                      : `Found on your login shell's PATH${info.claude.version === undefined ? '' : ` · ${info.claude.version}`}. Give a full path to use another.`
                  : 'Clear it to use the one on your PATH.'
              }
            />
            <TextField
              {...field}
              k="agents.claude.args"
              label="Extra arguments"
              placeholder="e.g. --model sonnet"
              help="Added to every session. Flags that would stop Canopy following a session are refused."
            />
            {/* Sprint 7.1 (P10; ADR 0015 amended): Claude's task list, which Fly's feed shows. */}
            <SelectField
              {...field}
              k="agents.claude.taskTools"
              label="Task tools"
              options={[
                { value: 'on', label: 'On for Canopy’s sessions' },
                { value: 'when-present', label: 'Use when present' },
              ]}
              help="On sets CLAUDE_CODE_ENABLE_TODO_TOOLS=1 for each session Canopy starts, so Fly’s feed shows each task Claude makes and finishes. Use when present leaves it as your environment has it. A value you set yourself is always kept."
            />
            {/* T5-120: Canopy's own session belongs to no repo, so its ask line is set here, on by default. */}
            <h4>Canopy’s session</h4>
            <CheckField
              {...field}
              k="canopySession.askWithOptions"
              label="Ask with options"
              help="Canopy’s own session asks a question with a few answers (a yes or no, a pick, an OK to go ahead) as Claude Code’s question, the recommended option first, so Fly answers it with a key; an open question stays in text. Canopy adds one line to its system prompt with --append-system-prompt, from its next start. A repo’s sessions follow the repo’s own setting."
            />
          </>
        )}
        {repo !== undefined && (
          <>
            <h2>{repo.name}</h2>
            <p className="settings-sub">{repo.path}</p>
            <h4>Worktrees</h4>
            <div className="settings-field">
              <label htmlFor="repo-worktrees">Second session</label>
              <select
                id="repo-worktrees"
                value={repo.worktrees}
                onChange={(event) => {
                  onRepoWorktrees(repo, event.target.value as WorktreeChoice);
                }}
              >
                {WORKTREE_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <span className="settings-help">Where a second session on this repo runs.</span>
            </div>
            <div className="settings-field">
              <label htmlFor="repo-found">Worktrees made outside Canopy</label>
              <select
                id="repo-found"
                value={repo.found}
                onChange={(event) => {
                  onRepoFound(repo, event.target.value as FoundWorktrees);
                }}
              >
                {FOUND_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <span className="settings-help">
                Found in the repo&apos;s git while Canopy has focus, and shown in the sidebar under
                the repo. A found worktree gets no session of its own: start one from its row.
              </span>
            </div>
            {hidden(repo).length > 0 && (
              <div className="settings-field">
                <span className="settings-label">Not in the sidebar</span>
                <ul className="settings-worktrees" aria-label="Worktrees not in the sidebar">
                  {hidden(repo).map((w) => (
                    <li key={w.path} title={w.path}>
                      <span>{w.branch ?? w.name}</span>
                      <button
                        type="button"
                        aria-label={`Add ${w.branch ?? w.name}`}
                        onClick={() => {
                          onAddWorktree(repo, w.path);
                        }}
                      >
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <SetupScriptField repo={repo} onChange={onRepoSetupScript} />
            <h4>Plan</h4>
            <PlanSourceField
              repo={repo}
              onChange={onRepoPlan}
              onMorePlans={onRepoMorePlans}
              onPlanSearch={onRepoPlanSearch}
            />
            {/* The workflow plugin (sprint 5.3) */}
            <WorkflowPluginField repo={repo} onChange={onRepoWorkflow} />
            <RepoStartInFields repo={repo} settings={settings} onChange={onRepoStartIn} />
            {/* Issues (sprint 5.8) */}
            <IssuesField repo={repo} onChange={onRepoIssues} />
            {/* Sprint 7.6 (P2): the repo's own mode, the start tick's pre-set. */}
            <div className="settings-field">
              <label htmlFor="repo-mode">A batch&apos;s mode starts as</label>
              <select
                id="repo-mode"
                value={settings.modes.repos[repo.path] ?? 'default'}
                onChange={(event) => {
                  onRepoMode(repo, event.target.value as RepoMode);
                }}
              >
                <option value="default">
                  Use the default (
                  {MODE_CHOICES.find((c) => c.value === settings.modes.default)?.label})
                </option>
                {MODE_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <span className="settings-help">
                What this repo&apos;s batch start pre-sets its mode menu to; you choose at each
                start.
              </span>
            </div>
            {/* Sprint 7.4 (P6): the lead's proposals, counted against the criteria for real answering. */}
            <ShadowSettings view={shadow[repo.path]} />
            {/* Sprint 5.12 (P3): where Canopy's notices go, picked from a session card's right-click menu. */}
            <div className="settings-field">
              <span className="settings-label">The batch&apos;s lead</span>
              <span className="settings-coordinator">
                {coordinator(repo) ?? 'None: branches merge one at a time'}
                {coordinator(repo) !== undefined && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearCoordinator(repo);
                    }}
                  >
                    Clear
                  </button>
                )}
              </span>
              <span className="settings-help">
                The session that runs this repo&apos;s batch: the sessions it starts join it, and
                their branches merge as one train it gates. Its batch&apos;s events go to it; each
                other session hears only what it must act on. A session that starts others becomes
                the lead when there is none; or right-click a running session&apos;s card and choose{' '}
                <em>Make this the repo&apos;s lead</em>. When it ends, there is none.
              </span>
            </div>
            <ProjectFields repo={repo} settings={settings} />
          </>
        )}
      </div>
    </div>
  );
}

function NavItem({
  page,
  current,
  onPage,
  children,
}: {
  readonly page: SettingsPage;
  readonly current: SettingsPage;
  readonly onPage: (page: SettingsPage) => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={page === current ? 'settings-nav-item on' : 'settings-nav-item'}
      aria-current={page === current ? 'page' : undefined}
      onClick={() => {
        onPage(page);
      }}
    >
      {children}
    </button>
  );
}

interface FieldProps<K extends SettingKey> {
  readonly k: K;
  readonly label: string;
  readonly help?: string | undefined;
  readonly settings: Settings;
  readonly errors: Errors;
  readonly save: <J extends SettingKey>(key: J, value: SettingValues[J]) => Promise<boolean>;
}

function valueOf<K extends SettingKey>(settings: Settings, key: K): SettingValues[K] {
  let node: unknown = settings;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)[part];
  return node as SettingValues[K];
}

function fieldId(key: SettingKey): string {
  return `setting-${key.replaceAll('.', '-')}`;
}

/**
 * Sprint 7.5 (P1, P3, P5): the permission mode a repo's sessions start in, and its spend figure a day. Each is saved as
 * it's made, through its own call; main checks it and the settings come back changed.
 */
function ProjectFields({ repo, settings }: { readonly repo: Repo; readonly settings: Settings }) {
  const mode: RepoPermissionMode = settings.projects.permissionModes[repo.path] ?? 'default';
  const figure = settings.projects.spendFigures[repo.path];
  const saved = figure === undefined ? '' : String(figure);
  // What's typed and not yet saved; undefined shows the saved figure.
  const [draft, setDraftState] = useState<string | undefined>();
  // The draft as last set, read when a save ends (T7-9).
  const draftRef = useRef<string | undefined>(undefined);
  const setDraft = (next: string | undefined) => {
    draftRef.current = next;
    setDraftState(next);
  };
  const [error, setError] = useState<string | undefined>();
  // P3: a `--permission-mode` in the extra arguments comes before the repo's, so the repo's wins.
  const argsMode = /(^|\s)--permission-mode(=|\s|$)/.test(settings.agents.claude.args);
  const saveFigure = async () => {
    const typed = draft;
    if (typed === undefined) return;
    const text = typed.trim().replace(/^\$/, '');
    if (text === saved) {
      setDraft(undefined);
      setError(undefined);
      return;
    }
    const result = await window.canopy.setRepoSpendFigure(
      repo.path,
      text === '' ? null : Number(text),
    );
    // A save's end clears the draft and sets the error only while the field still holds the text it saved (T7-9): an
    // edit typed while it was on the way stays a draft, so Esc still undoes it.
    if (draftRef.current !== typed) return;
    setError(result.kind === 'refused' ? result.reason : undefined);
    if (result.kind === 'saved') setDraft(undefined);
  };
  return (
    <>
      <h4>Sessions</h4>
      <div className="settings-field">
        <label htmlFor="repo-permission-mode">Permission mode</label>
        <select
          id="repo-permission-mode"
          value={mode}
          onChange={(event) => {
            void window.canopy.setRepoPermissionMode(
              repo.path,
              event.target.value as RepoPermissionMode,
            );
          }}
        >
          {PERMISSION_MODE_CHOICES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <span className="settings-help">
          The Claude Code permission mode this repo&apos;s sessions start or reopen in, passed with{' '}
          <code>--permission-mode</code>. <em>Your default</em> passes none, so they start in your
          own Claude Code default. Your Claude Code settings are never changed.
          {argsMode && mode !== 'default' && (
            <>
              {' '}
              Your extra arguments in <em>Claude</em> name a permission mode too: this one wins.
            </>
          )}
        </span>
      </div>
      {/* T5-116: the ask line, on unless turned off for this repo. */}
      <div className="settings-field">
        <label htmlFor="repo-ask-with-options">Ask with options</label>
        <input
          id="repo-ask-with-options"
          type="checkbox"
          checked={settings.projects.askInText[repo.path] !== true}
          onChange={(event) => {
            void window.canopy.setRepoAskWithOptions(repo.path, event.target.checked);
          }}
        />
        <span className="settings-help">
          This repo&apos;s sessions ask a question with a few answers (a yes or no, a pick, an OK to
          commit or merge) as Claude Code&apos;s question, the recommended option first, so{' '}
          <em>Fly</em> answers it with a key; an open question stays in text. Canopy adds one line
          to the session&apos;s system prompt with <code>--append-system-prompt</code>, from the
          next session started or reopened. Nothing is written to the repo or your Claude Code
          settings.
        </span>
      </div>
      <div className="settings-field">
        <label htmlFor="repo-spend-figure">Spend figure a day</label>
        <input
          id="repo-spend-figure"
          className={error === undefined ? 'num' : 'num bad'}
          inputMode="decimal"
          placeholder="None"
          value={draft ?? saved}
          aria-invalid={error === undefined ? undefined : true}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onBlur={() => void saveFigure()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void saveFigure();
            // An Esc that undoes a draft doesn't also close Settings, as the other fields' own.
            if (event.key === 'Escape' && draft !== undefined) {
              event.preventDefault();
              setDraft(undefined);
              setError(undefined);
            }
          }}
        />
        <Notes
          error={error}
          help="In dollars. When this repo's spend today passes it, Activity logs it once; nothing else changes. Empty for none."
        />
      </div>
    </>
  );
}

function Notes({
  help,
  error,
}: {
  readonly help?: string | undefined;
  readonly error?: string | undefined;
}) {
  return (
    <>
      {error !== undefined && (
        <span className="settings-error" role="alert">
          {error}
        </span>
      )}
      {help !== undefined && <span className="settings-help">{help}</span>}
    </>
  );
}

function SelectField<K extends SettingKey>({
  k,
  label,
  help,
  settings,
  errors,
  save,
  options,
}: FieldProps<K> & {
  readonly options: readonly { value: string; label: string; disabled?: boolean }[];
}) {
  return (
    <div className="settings-field">
      <label htmlFor={fieldId(k)}>{label}</label>
      <select
        id={fieldId(k)}
        value={String(valueOf(settings, k))}
        onChange={(event) => {
          void save(k, event.target.value as SettingValues[K]);
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <Notes help={help} error={errors[k]} />
    </div>
  );
}

function RadioField<K extends SettingKey>({
  k,
  label,
  help,
  settings,
  errors,
  save,
  options,
}: FieldProps<K> & {
  readonly options: readonly { value: string; label: string; note?: string }[];
}) {
  return (
    <div className="settings-field" role="radiogroup" aria-label={label}>
      <span className="settings-label">{label}</span>
      <span className="settings-radios">
        {options.map((o) => (
          <label key={o.value}>
            <input
              type="radio"
              name={fieldId(k)}
              checked={valueOf(settings, k) === o.value}
              onChange={() => {
                void save(k, o.value as SettingValues[K]);
              }}
            />
            {o.label}
            {o.note !== undefined && <span className="settings-note"> ({o.note})</span>}
          </label>
        ))}
      </span>
      <Notes help={help} error={errors[k]} />
    </div>
  );
}

/**
 * A text or number field: typed into freely, saved on Enter or when it loses focus. Esc puts back the saved value
 * (and doesn't close Settings while there's something to put back).
 */
function DraftField<K extends SettingKey>({
  k,
  label,
  help,
  settings,
  errors,
  save,
  placeholder,
  numeric,
  wide,
}: FieldProps<K> & {
  readonly placeholder?: string;
  readonly numeric?: boolean;
  readonly wide?: boolean;
}) {
  const saved = String(valueOf(settings, k));
  const [draft, setDraft] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  // A change saved elsewhere (or tidied by main) replaces an untouched draft.
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }
  const commit = () => {
    if (draft === saved) return;
    const value = numeric === true ? Number(draft.trim()) : draft;
    if (numeric === true && (draft.trim() === '' || !Number.isFinite(value))) {
      void save(k, draft as SettingValues[K]);
      return;
    }
    void save(k, value as SettingValues[K]);
  };
  return (
    <div className="settings-field">
      <label htmlFor={fieldId(k)}>{label}</label>
      <input
        id={fieldId(k)}
        className={[
          numeric === true ? (wide === true ? 'num wide' : 'num') : '',
          errors[k] === undefined ? '' : 'bad',
        ]
          .join(' ')
          .trim()}
        inputMode={numeric === true ? 'numeric' : undefined}
        spellCheck={false}
        autoComplete="off"
        value={draft}
        placeholder={placeholder}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          if (event.key === 'Escape' && draft !== saved) {
            event.preventDefault();
            setDraft(saved);
          }
        }}
      />
      <Notes help={help} error={errors[k]} />
    </div>
  );
}

/** A setting that's on or off, saved at once. */
function CheckField<K extends SettingKey>({
  k,
  label,
  help,
  settings,
  errors,
  save,
}: FieldProps<K>) {
  return (
    <div className="settings-field">
      <label htmlFor={fieldId(k)}>{label}</label>
      <input
        id={fieldId(k)}
        type="checkbox"
        checked={valueOf(settings, k) === true}
        onChange={(event) => {
          void save(k, event.target.checked as SettingValues[K]);
        }}
      />
      <Notes help={help} error={errors[k]} />
    </div>
  );
}

function TextField<K extends SettingKey>(props: FieldProps<K> & { readonly placeholder?: string }) {
  return <DraftField {...props} />;
}

function NumberField<K extends SettingKey>(props: FieldProps<K> & { readonly wide?: boolean }) {
  return <DraftField {...props} numeric />;
}

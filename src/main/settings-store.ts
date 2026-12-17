/**
 * Canopy's settings (sprint 2.4, ADR 0015), kept in `settings.json` in its app data with the rules of ADR 0008: a
 * versioned JSON file, written atomically and readable only by the user; a file that isn't JSON is set aside, and a
 * newer Canopy's file is left alone and nothing is saved over it.
 *
 * Each setting is read on its own: a missing or unusable value (e.g. edited by hand) takes its default, and the rest
 * are kept. The defaults are what Canopy did before Settings existed.
 *
 * Every value is checked here before it's saved or used (ADR 0007): its type and range, then, through `MachineCheck`,
 * what depends on this machine (an editor installed, an executable present, the agent's own rules for its flags).
 */
import type {
  EditorChoice,
  SetSettingResult,
  SettingKey,
  Settings,
  SettingValues,
  TaskTools,
  WorktreeBaseRule,
} from '../shared/api';
import { TASK_TOOLS } from '../shared/api'; // sprint 7.1
import { isStartIn } from '../shared/start';
import { isMode, isRepoMode, type Mode, type RepoMode } from '../shared/modes'; // sprint 7.6
import {
  checkSpendFigure,
  isPermissionMode,
  isRepoPermissionMode,
  type PermissionMode,
  type RepoPermissionMode,
} from '../shared/project-settings'; // sprint 7.5
import { VersionedFile } from './json-file';
import { isWorktreeChoice } from './repo-store';

const VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  worktrees: { newRepoChoice: 'ask', base: 'default-branch' },
  editor: { choice: 'vscode', command: '' },
  terminal: {
    fontFamily: 'Menlo, Monaco, "SF Mono", monospace',
    fontSize: 13,
    scrollback: 10_000,
    editorFontSize: 12,
    editorWrap: false,
  },
  agents: { claude: { path: '', args: '', taskTools: 'on' } }, // taskTools: sprint 7.1, P10
  plans: { sprintsStartIn: 'worktree', tasksStartIn: 'worktree' },
  // Sprint 7.6 (P2): manual until the user changes it; a repo with no mode of its own takes the default.
  modes: { default: 'manual', repos: {} },
  // Sprint 7.5 (P1, P5): no repo has a permission mode or a spend figure of its own until the user sets one.
  // T5-116: every repo has *Ask with options* on until the user turns it off.
  projects: { permissionModes: {}, spendFigures: {}, askInText: {} },
  // T5-120: Canopy's own session gets the ask line until the user turns it off.
  canopySession: { askWithOptions: true },
};

export const SETTING_KEYS: readonly SettingKey[] = [
  'worktrees.newRepoChoice',
  'worktrees.base',
  'editor.choice',
  'editor.command',
  'terminal.fontFamily',
  'terminal.fontSize',
  'terminal.scrollback',
  'terminal.editorFontSize',
  'terminal.editorWrap',
  'agents.claude.path',
  'agents.claude.args',
  'agents.claude.taskTools', // sprint 7.1
  'plans.sprintsStartIn',
  'plans.tasksStartIn',
  'modes.default', // sprint 7.6
  'canopySession.askWithOptions', // T5-120
];

export function isSettingKey(value: unknown): value is SettingKey {
  return typeof value === 'string' && (SETTING_KEYS as readonly string[]).includes(value);
}

/** Font sizes and scrollback Canopy accepts: wide enough for any screen, narrow enough to stay usable. */
export const LIMITS = {
  fontSize: { min: 8, max: 32 },
  scrollback: { min: 1_000, max: 100_000 },
  text: 1_000,
} as const;

const BASE_RULES: readonly unknown[] = [
  'default-branch',
  'folder-branch',
] satisfies WorktreeBaseRule[];
const EDITORS: readonly unknown[] = ['vscode', 'cursor', 'zed', 'custom'] satisfies EditorChoice[];

type Checked<K extends SettingKey> =
  | { readonly ok: true; readonly value: SettingValues[K] }
  | { readonly ok: false; readonly reason: string };

function integerIn(
  value: unknown,
  min: number,
  max: number,
  what: string,
): Checked<'terminal.fontSize'> {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return { ok: false, reason: `The ${what} must be a whole number.` };
  }
  if (value < min || value > max) {
    return { ok: false, reason: `The ${what} must be from ${String(min)} to ${String(max)}.` };
  }
  return { ok: true, value };
}

function text(value: unknown, what: string, allowEmpty: boolean): Checked<'editor.command'> {
  if (typeof value !== 'string') return { ok: false, reason: `The ${what} must be text.` };
  const trimmed = value.trim();
  if (!allowEmpty && trimmed === '') return { ok: false, reason: `The ${what} can't be empty.` };
  if (trimmed.length > LIMITS.text) return { ok: false, reason: `The ${what} is too long.` };
  // Control characters (a NUL, a newline) never belong in a font name, a path or a command line.
  if (/\p{Cc}/u.test(trimmed))
    return { ok: false, reason: `The ${what} can't contain control characters.` };
  return { ok: true, value: trimmed };
}

/** Checks a value's type and range, and tidies it (trims text). What depends on the machine is checked elsewhere. */
export function checkValue<K extends SettingKey>(key: K, value: unknown): Checked<K> {
  const result = ((): Checked<SettingKey> => {
    switch (key) {
      case 'worktrees.newRepoChoice':
        return isWorktreeChoice(value)
          ? { ok: true, value }
          : { ok: false, reason: 'Unknown choice.' };
      case 'worktrees.base':
        return BASE_RULES.includes(value)
          ? { ok: true, value: value as WorktreeBaseRule }
          : { ok: false, reason: 'Unknown choice.' };
      case 'editor.choice':
        return EDITORS.includes(value)
          ? { ok: true, value: value as EditorChoice }
          : { ok: false, reason: 'Unknown editor.' };
      case 'editor.command':
        return text(value, 'command', true);
      case 'terminal.fontFamily':
        return text(value, 'font', false);
      case 'terminal.fontSize':
      case 'terminal.editorFontSize':
        return integerIn(value, LIMITS.fontSize.min, LIMITS.fontSize.max, 'size');
      case 'terminal.scrollback':
        return integerIn(value, LIMITS.scrollback.min, LIMITS.scrollback.max, 'scrollback');
      case 'terminal.editorWrap':
        return typeof value === 'boolean'
          ? { ok: true, value }
          : { ok: false, reason: 'Must be on or off.' };
      case 'agents.claude.path':
        return text(value, 'path', true);
      case 'agents.claude.args':
        return text(value, 'arguments', true);
      // Sprint 7.1, P10.
      case 'agents.claude.taskTools':
        return (TASK_TOOLS as readonly unknown[]).includes(value)
          ? { ok: true, value: value as TaskTools }
          : { ok: false, reason: 'Unknown choice.' };
      // Sprint 5.2, P3.
      case 'plans.sprintsStartIn':
      case 'plans.tasksStartIn':
        return isStartIn(value) ? { ok: true, value } : { ok: false, reason: 'Unknown choice.' };
      // Sprint 7.6, P2.
      case 'modes.default':
        return isMode(value) ? { ok: true, value } : { ok: false, reason: 'Unknown mode.' };
      // T5-120.
      case 'canopySession.askWithOptions':
        return typeof value === 'boolean'
          ? { ok: true, value }
          : { ok: false, reason: 'Must be on or off.' };
    }
    return { ok: false, reason: 'Unknown setting.' };
  })();
  return result as Checked<K>;
}

/** `settings` with one value changed. */
export function withSetting<K extends SettingKey>(
  settings: Settings,
  key: K,
  value: SettingValues[K],
): Settings {
  const [section, field, sub] = key.split('.') as [string, string, string | undefined];
  if (section === 'agents' && sub !== undefined) {
    const agents = settings.agents as unknown as Record<string, Record<string, unknown>>;
    return {
      ...settings,
      agents: { ...settings.agents, [field]: { ...agents[field], [sub]: value } },
    };
  }
  const sections = settings as unknown as Record<string, Record<string, unknown>>;
  return { ...settings, [section]: { ...sections[section], [field]: value } };
}

/** One setting's value in `settings`. */
export function settingOf<K extends SettingKey>(settings: Settings, key: K): SettingValues[K] {
  let node: unknown = settings;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)[part];
  return node as SettingValues[K];
}

/** The settings a file holds: each usable value kept, the rest from the defaults. */
export function settingsFromFile(data: Readonly<Record<string, unknown>>): Settings {
  let settings = DEFAULT_SETTINGS;
  for (const key of SETTING_KEYS) {
    let node: unknown = data;
    for (const part of key.split('.')) {
      node =
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined;
    }
    if (node === undefined) continue;
    const checked = checkValue(key, node);
    if (checked.ok) settings = withSetting(settings, key, checked.value);
  }
  return {
    ...settings,
    modes: { ...settings.modes, repos: repoModesFromFile(data) },
    projects: projectsFromFile(data), // sprint 7.5
  };
}

/**
 * Sprint 7.5 (P1, P5): each repo's permission mode and spend figure, by its folder, as the file has them. An entry that
 * isn't an absolute folder with a known mode, or a figure `checkSpendFigure` takes, is dropped (the repo then has
 * none), and the rest are kept.
 */
function projectsFromFile(data: Readonly<Record<string, unknown>>): Settings['projects'] {
  const projects = data['projects'];
  const field = (name: string): Record<string, unknown> => {
    if (typeof projects !== 'object' || projects === null) return {};
    const value = (projects as Record<string, unknown>)[name];
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  };
  const permissionModes: Record<string, PermissionMode> = {};
  for (const [path, mode] of Object.entries(field('permissionModes')))
    if (path.startsWith('/') && isPermissionMode(mode)) permissionModes[path] = mode;
  const spendFigures: Record<string, number> = {};
  for (const [path, figure] of Object.entries(field('spendFigures'))) {
    const checked = checkSpendFigure(figure);
    if (path.startsWith('/') && checked.ok && checked.value !== undefined)
      spendFigures[path] = checked.value;
  }
  // T5-116: a repo with *Ask with options* off is kept as `true`; any other entry is dropped, so the repo has it on.
  const askInText: Record<string, true> = {};
  for (const [path, value] of Object.entries(field('askInText')))
    if (path.startsWith('/') && value === true) askInText[path] = true;
  return { permissionModes, spendFigures, askInText };
}

/**
 * Sprint 7.6 (P2): each repo's own mode, by its folder, as the file has them: an absolute folder and a mode each; any
 * other entry is dropped, and the rest kept.
 */
function repoModesFromFile(data: Readonly<Record<string, unknown>>): Record<string, Mode> {
  const modes = data['modes'];
  if (typeof modes !== 'object' || modes === null) return {};
  const repos = (modes as Record<string, unknown>)['repos'];
  if (typeof repos !== 'object' || repos === null || Array.isArray(repos)) return {};
  const kept: Record<string, Mode> = {};
  for (const [path, mode] of Object.entries(repos as Record<string, unknown>))
    if (path.startsWith('/') && isMode(mode)) kept[path] = mode;
  return kept;
}

/** `record` without `key` (sprint 7.5). */
function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

interface SettingsFile {
  readonly version: number;
  readonly [field: string]: unknown;
}

function isSettingsFile(value: unknown): value is SettingsFile {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const version = (value as Record<string, unknown>)['version'];
  return typeof version === 'number' && Number.isInteger(version) && version >= 1;
}

/** Checks what depends on this machine; resolves a reason to refuse, or undefined. */
export type MachineCheck = <K extends SettingKey>(
  key: K,
  value: SettingValues[K],
  settings: Settings,
) => Promise<string | undefined>;

export class SettingsStore {
  #settings: Settings = DEFAULT_SETTINGS;
  #warning: string | undefined;
  readonly #file: VersionedFile<SettingsFile>;

  constructor(
    file: string,
    private readonly machineCheck: MachineCheck,
  ) {
    this.#file = new VersionedFile(file, VERSION, isSettingsFile);
  }

  /** Reads the file once, at startup. */
  async load(): Promise<void> {
    const loaded = await this.#file.read();
    switch (loaded.kind) {
      case 'ok':
        this.#settings = settingsFromFile(loaded.data);
        break;
      case 'missing':
        break;
      case 'set-aside':
        this.#warning = `Your settings file couldn't be read and was set aside as ${loaded.aside}. Canopy uses its defaults.`;
        break;
      case 'newer':
        this.#warning =
          'Your settings were saved by a newer Canopy. This one uses its defaults and saves nothing over them.';
        break;
      case 'unreadable':
        this.#warning =
          "Your settings file couldn't be read. Canopy uses its defaults and won't write over it.";
        break;
    }
  }

  get settings(): Settings {
    return this.#settings;
  }

  /** Why the saved settings couldn't be used, if they couldn't. */
  get warning(): string | undefined {
    return this.#warning;
  }

  /**
   * Runs the machine checks on saved values of `keys` (at startup: a file edited by hand, or a program since removed).
   * A refused one is used as its default for this run, without saving, and the warning says why.
   */
  async recheck(keys: readonly SettingKey[]): Promise<void> {
    for (const key of keys) {
      const value = settingOf(this.#settings, key);
      if (value === settingOf(DEFAULT_SETTINGS, key)) continue;
      const reason = await this.machineCheck(key, value, this.#settings);
      if (reason === undefined) continue;
      this.#settings = withSetting(this.#settings, key, settingOf(DEFAULT_SETTINGS, key));
      const note = `A saved setting isn't used: ${reason}`;
      this.#warning = this.#warning === undefined ? note : `${this.#warning} ${note}`;
    }
  }

  /** Checks one value and, if it's usable, saves it. */
  async set(key: unknown, value: unknown): Promise<SetSettingResult> {
    if (!isSettingKey(key)) return { kind: 'refused', reason: 'Unknown setting.' };
    const checked = checkValue(key, value);
    if (!checked.ok) return { kind: 'refused', reason: checked.reason };
    const reason = await this.machineCheck(key, checked.value, this.#settings);
    if (reason !== undefined) return { kind: 'refused', reason };
    this.#settings = withSetting(this.#settings, key, checked.value);
    await this.#file.write({ version: VERSION, ...this.#settings });
    return { kind: 'saved', settings: this.#settings };
  }

  // Sprint 7.6 (P2, P5): a repo's own mode, and *All to manual*.

  /** A repo's own mode, by its folder: `default` when it follows the global default. */
  repoMode(repoPath: string): RepoMode {
    return this.#settings.modes.repos[repoPath] ?? 'default';
  }

  /**
   * Sets a repo's own mode (P2); `default` forgets it. The folder is one main checked is a listed repo. False when the
   * mode isn't one.
   */
  async setRepoMode(repoPath: string, mode: unknown): Promise<boolean> {
    if (!isRepoMode(mode) || !repoPath.startsWith('/')) return false;
    const others = Object.entries(this.#settings.modes.repos).filter(([path]) => path !== repoPath);
    const repos: Record<string, Mode> = Object.fromEntries(
      mode === 'default' ? others : [...others, [repoPath, mode]],
    );
    await this.#saveModes({ ...this.#settings.modes, repos });
    return true;
  }

  /** *All to manual* (P5): the global default and every repo's own mode. */
  async allToManual(): Promise<void> {
    const repos: Record<string, Mode> = {};
    for (const path of Object.keys(this.#settings.modes.repos)) repos[path] = 'manual';
    await this.#saveModes({ default: 'manual', repos });
  }

  async #saveModes(modes: Settings['modes']): Promise<void> {
    this.#settings = { ...this.#settings, modes };
    await this.#file.write({ version: VERSION, ...this.#settings });
  }

  // Sprint 7.5 (P1, P5): a repo's permission mode and spend figure.

  /** The permission mode a repo's sessions start in, by its folder: `default` when it passes none. */
  permissionMode(repoPath: string): RepoPermissionMode {
    return this.#settings.projects.permissionModes[repoPath] ?? 'default';
  }

  /** A repo's spend figure a day, in dollars, by its folder; undefined when it has none. */
  spendFigure(repoPath: string): number | undefined {
    return this.#settings.projects.spendFigures[repoPath];
  }

  /**
   * Sets the permission mode a repo's sessions start in (P1); `default` forgets it. The folder is one main checked is a
   * listed repo. False when the mode isn't one.
   */
  async setPermissionMode(repoPath: string, mode: unknown): Promise<boolean> {
    if (!isRepoPermissionMode(mode) || !repoPath.startsWith('/')) return false;
    const others = without(this.#settings.projects.permissionModes, repoPath);
    const permissionModes = mode === 'default' ? others : { ...others, [repoPath]: mode };
    await this.#saveProjects({ ...this.#settings.projects, permissionModes });
    return true;
  }

  /** Sets a repo's spend figure (P5); `null` clears it. The reason when the figure is refused. */
  async setSpendFigure(repoPath: string, figure: unknown): Promise<string | undefined> {
    if (!repoPath.startsWith('/')) return 'Unknown repo.';
    const checked = checkSpendFigure(figure);
    if (!checked.ok) return checked.reason;
    const others = without(this.#settings.projects.spendFigures, repoPath);
    const spendFigures =
      checked.value === undefined ? others : { ...others, [repoPath]: checked.value };
    await this.#saveProjects({ ...this.#settings.projects, spendFigures });
    return undefined;
  }

  /** T5-116: whether a repo's sessions get the ask line, by its folder: on unless the user turned it off. */
  askWithOptions(repoPath: string): boolean {
    return this.#settings.projects.askInText[repoPath] !== true;
  }

  /**
   * T5-116: turns a repo's *Ask with options* on or off; on forgets the entry. The folder is one main checked is a
   * listed repo. False when `on` isn't a boolean.
   */
  async setAskWithOptions(repoPath: string, on: unknown): Promise<boolean> {
    if (typeof on !== 'boolean' || !repoPath.startsWith('/')) return false;
    const others = without(this.#settings.projects.askInText, repoPath);
    const askInText = on ? others : { ...others, [repoPath]: true as const };
    await this.#saveProjects({ ...this.#settings.projects, askInText });
    return true;
  }

  async #saveProjects(projects: Settings['projects']): Promise<void> {
    this.#settings = { ...this.#settings, projects };
    await this.#file.write({ version: VERSION, ...this.#settings });
  }

  flush(): Promise<void> {
    return this.#file.flush();
  }
}

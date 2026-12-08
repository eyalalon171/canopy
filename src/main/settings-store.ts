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
  WorktreeBaseRule,
} from '../shared/api';
import { isStartIn } from '../shared/start';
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
  agents: { claude: { path: '', args: '' } },
  plans: { sprintsStartIn: 'worktree', tasksStartIn: 'worktree' },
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
  'plans.sprintsStartIn',
  'plans.tasksStartIn',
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
      // Sprint 5.2, P3.
      case 'plans.sprintsStartIn':
      case 'plans.tasksStartIn':
        return isStartIn(value) ? { ok: true, value } : { ok: false, reason: 'Unknown choice.' };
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
  return settings;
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

  flush(): Promise<void> {
    return this.#file.flush();
  }
}

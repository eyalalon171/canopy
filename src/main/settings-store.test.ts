import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import {
  checkValue,
  DEFAULT_SETTINGS,
  settingOf,
  settingsFromFile,
  SettingsStore,
  withSetting,
  type MachineCheck,
} from './settings-store';

const allow: MachineCheck = () => Promise.resolve(undefined);

let dir: string;
let file: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'canopy-settings-'));
  file = join(dir, 'settings.json');
});

describe('checkValue', () => {
  it('accepts values of the right type and range, and trims text', () => {
    expect(checkValue('terminal.fontSize', 14)).toEqual({ ok: true, value: 14 });
    expect(checkValue('terminal.fontFamily', '  Fira Code ')).toEqual({
      ok: true,
      value: 'Fira Code',
    });
    expect(checkValue('editor.choice', 'zed')).toEqual({ ok: true, value: 'zed' });
    expect(checkValue('worktrees.base', 'folder-branch')).toEqual({
      ok: true,
      value: 'folder-branch',
    });
    expect(checkValue('agents.claude.args', '')).toEqual({ ok: true, value: '' });
    expect(checkValue('terminal.editorWrap', true)).toEqual({ ok: true, value: true });
  });

  // Sprint 7.1 (P10): Claude's task tools, on by default.
  it("checks the task tools' choice, on by default", () => {
    expect(DEFAULT_SETTINGS.agents.claude.taskTools).toBe('on');
    expect(checkValue('agents.claude.taskTools', 'when-present')).toEqual({
      ok: true,
      value: 'when-present',
    });
    expect(checkValue('agents.claude.taskTools', 'off')).toEqual({
      ok: false,
      reason: 'Unknown choice.',
    });
    expect(settingsFromFile({ agents: { claude: { args: '-x' } } }).agents.claude.taskTools).toBe(
      'on',
    );
  });

  it('refuses the wrong type, a value out of range, and control characters', () => {
    expect(checkValue('terminal.fontSize', '14')).toMatchObject({ ok: false });
    expect(checkValue('terminal.fontSize', 7)).toEqual({
      ok: false,
      reason: 'The size must be from 8 to 32.',
    });
    expect(checkValue('terminal.fontSize', 12.5)).toMatchObject({ ok: false });
    expect(checkValue('terminal.scrollback', 500)).toMatchObject({ ok: false });
    expect(checkValue('terminal.fontFamily', '  ')).toMatchObject({ ok: false });
    expect(checkValue('agents.claude.path', '/bin/claude\n--x')).toMatchObject({ ok: false });
    expect(checkValue('editor.choice', 'emacs')).toMatchObject({ ok: false });
    expect(checkValue('worktrees.newRepoChoice', 'sometimes')).toMatchObject({ ok: false });
    expect(checkValue('terminal.editorWrap', 'on')).toMatchObject({ ok: false });
  });
});

describe('withSetting and settingOf', () => {
  it('change one value and read it back, the agents section included', () => {
    const changed = withSetting(
      withSetting(DEFAULT_SETTINGS, 'terminal.fontSize', 16),
      'agents.claude.args',
      '--model sonnet',
    );
    expect(changed.terminal).toEqual({ ...DEFAULT_SETTINGS.terminal, fontSize: 16 });
    expect(settingOf(changed, 'agents.claude.args')).toBe('--model sonnet');
    expect(DEFAULT_SETTINGS.terminal.fontSize).toBe(13);
  });
});

describe('settingsFromFile', () => {
  it('keeps each usable value and takes defaults for the rest', () => {
    const settings = settingsFromFile({
      version: 1,
      terminal: { fontSize: 99, scrollback: 2000, editorWrap: 1 },
      editor: { choice: 'cursor' },
      somethingNew: true,
    });
    expect(settings.terminal.fontSize).toBe(DEFAULT_SETTINGS.terminal.fontSize);
    expect(settings.terminal.scrollback).toBe(2000);
    expect(settings.terminal.editorWrap).toBe(false);
    expect(settings.editor).toEqual({ choice: 'cursor', command: '' });
  });
});

describe('SettingsStore', () => {
  it('starts from the defaults when there is no file, and saves a change privately', async () => {
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(store.settings).toEqual(DEFAULT_SETTINGS);
    expect(await store.set('terminal.fontSize', 15)).toMatchObject({ kind: 'saved' });
    const saved = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
    expect(saved['version']).toBe(1);
    expect(saved['terminal']).toMatchObject({ fontSize: 15 });
    const again = new SettingsStore(file, allow);
    await again.load();
    expect(again.settings.terminal.fontSize).toBe(15);
  });

  it('refuses an unknown key, a bad value, and what the machine check refuses, saving nothing', async () => {
    const store = new SettingsStore(file, (key) =>
      Promise.resolve(key === 'editor.choice' ? 'Zed wasn’t found.' : undefined),
    );
    await store.load();
    expect(await store.set('nope', 1)).toEqual({ kind: 'refused', reason: 'Unknown setting.' });
    expect(await store.set('terminal.fontSize', 100)).toMatchObject({ kind: 'refused' });
    expect(await store.set('editor.choice', 'zed')).toEqual({
      kind: 'refused',
      reason: 'Zed wasn’t found.',
    });
    expect(store.settings).toEqual(DEFAULT_SETTINGS);
    await expect(readFile(file)).rejects.toThrow();
  });

  it('sets aside a file that is not JSON, and says so', async () => {
    await writeFile(file, '{ not json');
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(store.settings).toEqual(DEFAULT_SETTINGS);
    expect(store.warning).toMatch(/set aside as settings\.json\.corrupt-/);
    expect((await readdir(dir)).some((name) => name.startsWith('settings.json.corrupt-'))).toBe(
      true,
    );
  });

  it("leaves a newer Canopy's file alone and saves nothing over it", async () => {
    const newer = JSON.stringify({ version: 2, terminal: { fontSize: 20 } });
    await writeFile(file, newer);
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(store.settings).toEqual(DEFAULT_SETTINGS);
    expect(store.warning).toMatch(/newer Canopy/);
    await store.set('terminal.fontSize', 15);
    await store.flush();
    expect(await readFile(file, 'utf8')).toBe(newer);
  });
});

describe('modes (sprint 7.6, P2)', () => {
  it('starts manual, takes a mode as the default, and refuses anything else', () => {
    expect(DEFAULT_SETTINGS.modes).toEqual({ default: 'manual', repos: {} });
    expect(checkValue('modes.default', 'semi-auto')).toEqual({ ok: true, value: 'semi-auto' });
    // Sprint 7.4 (P3): full-auto is a mode too.
    expect(checkValue('modes.default', 'full-auto')).toEqual({ ok: true, value: 'full-auto' });
    expect(checkValue('modes.default', 'turbo')).toMatchObject({ ok: false });
  });

  it('reads each repo’s own mode from the file, dropping entries that aren’t one', () => {
    const read = settingsFromFile({
      modes: {
        default: 'semi-auto',
        repos: { '/w/app': 'semi-auto', '/w/site': 'manual', relative: 'manual', '/w/x': 'auto' },
      },
    });
    expect(read.modes).toEqual({
      default: 'semi-auto',
      repos: { '/w/app': 'semi-auto', '/w/site': 'manual' },
    });
  });

  it('saves a repo’s own mode, forgets it for the default, and keeps it across a relaunch', async () => {
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(store.repoMode('/w/app')).toBe('default');
    expect(await store.setRepoMode('/w/app', 'semi-auto')).toBe(true);
    expect(await store.setRepoMode('/w/app', 'auto')).toBe(false);
    expect((await store.set('modes.default', 'semi-auto')).kind).toBe('saved');
    expect(store.settings.modes.repos).toEqual({ '/w/app': 'semi-auto' }); // a default change keeps it
    await store.flush();
    const again = new SettingsStore(file, allow);
    await again.load();
    expect(again.settings.modes).toEqual({
      default: 'semi-auto',
      repos: { '/w/app': 'semi-auto' },
    });
    expect(await again.setRepoMode('/w/app', 'default')).toBe(true);
    expect(again.repoMode('/w/app')).toBe('default');
  });

  it('All to manual sets the default and every repo’s own mode to manual', async () => {
    const store = new SettingsStore(file, allow);
    await store.load();
    await store.set('modes.default', 'semi-auto');
    await store.setRepoMode('/w/app', 'semi-auto');
    await store.allToManual();
    expect(store.settings.modes).toEqual({ default: 'manual', repos: { '/w/app': 'manual' } });
  });
});

describe('project settings (sprint 7.5, P1, P5)', () => {
  it('reads each repo’s permission mode and spend figure from the file, dropping entries that aren’t one', () => {
    const read = settingsFromFile({
      projects: {
        permissionModes: {
          '/w/app': 'acceptEdits',
          '/w/site': 'manual',
          relative: 'auto',
          '/w/plan': 'plan',
          '/w/bypass': 'bypassPermissions',
        },
        spendFigures: { '/w/app': 12.5, '/w/site': -1, '/w/x': 'ten', '/w/y': 0.001, rel: 5 },
      },
    });
    expect(read.projects).toEqual({
      permissionModes: { '/w/app': 'acceptEdits', '/w/site': 'manual' },
      spendFigures: { '/w/app': 12.5 },
      askInText: {},
    });
    expect(settingsFromFile({ projects: 'nonsense' }).projects).toEqual({
      permissionModes: {},
      spendFigures: {},
      askInText: {},
    });
  });

  it('saves a repo’s permission mode, forgets it for Your default, and keeps it across a relaunch', async () => {
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(store.permissionMode('/w/app')).toBe('default');
    expect(await store.setPermissionMode('/w/app', 'auto')).toBe(true);
    expect(await store.setPermissionMode('/w/app', 'bypassPermissions')).toBe(false);
    expect(await store.setPermissionMode('relative', 'auto')).toBe(false);
    await store.flush();
    const again = new SettingsStore(file, allow);
    await again.load();
    expect(again.permissionMode('/w/app')).toBe('auto');
    expect(await again.setPermissionMode('/w/app', 'default')).toBe(true);
    expect(again.settings.projects.permissionModes).toEqual({});
  });

  it('checks a spend figure: positive, at most $10,000 and two decimals; null clears it', async () => {
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(await store.setSpendFigure('/w/app', 0)).toMatch(/more than \$0/);
    expect(await store.setSpendFigure('/w/app', 10_000.01)).toMatch(/at most \$10,000/);
    expect(await store.setSpendFigure('/w/app', 1.234)).toMatch(/two decimals/);
    expect(await store.setSpendFigure('/w/app', Number.NaN)).toMatch(/number of dollars/);
    expect(await store.setSpendFigure('/w/app', '5')).toMatch(/number of dollars/);
    expect(store.spendFigure('/w/app')).toBeUndefined();
    expect(await store.setSpendFigure('/w/app', 7.5)).toBeUndefined();
    expect(store.spendFigure('/w/app')).toBe(7.5);
    await store.flush();
    const again = new SettingsStore(file, allow);
    await again.load();
    expect(again.spendFigure('/w/app')).toBe(7.5);
    expect(await again.setSpendFigure('/w/app', null)).toBeUndefined();
    expect(again.spendFigure('/w/app')).toBeUndefined();
  });
});

describe('Ask with options (T5-116)', () => {
  it('reads the repos with it off from the file, dropping entries that aren’t one', () => {
    const read = settingsFromFile({
      projects: { askInText: { '/w/app': true, '/w/site': false, '/w/x': 'yes', rel: true } },
    });
    expect(read.projects.askInText).toEqual({ '/w/app': true });
  });

  it('is on by default, saves off, forgets it when on again, and keeps it across a relaunch', async () => {
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(store.askWithOptions('/w/app')).toBe(true);
    expect(await store.setAskWithOptions('/w/app', false)).toBe(true);
    expect(await store.setAskWithOptions('/w/app', 'off')).toBe(false);
    expect(await store.setAskWithOptions('relative', false)).toBe(false);
    expect(store.askWithOptions('/w/site')).toBe(true);
    await store.flush();
    const again = new SettingsStore(file, allow);
    await again.load();
    expect(again.askWithOptions('/w/app')).toBe(false);
    expect(await again.setAskWithOptions('/w/app', true)).toBe(true);
    expect(again.askWithOptions('/w/app')).toBe(true);
    expect(again.settings.projects.askInText).toEqual({});
  });
});

describe('Canopy’s session’s Ask with options (T5-120)', () => {
  it('is on by default, saved off and kept across a relaunch; a value that isn’t on or off is refused or dropped', async () => {
    expect(DEFAULT_SETTINGS.canopySession.askWithOptions).toBe(true);
    expect(settingsFromFile({ canopySession: { askWithOptions: 'no' } }).canopySession).toEqual({
      askWithOptions: true,
    });
    const store = new SettingsStore(file, allow);
    await store.load();
    expect(await store.set('canopySession.askWithOptions', 'off')).toEqual({
      kind: 'refused',
      reason: 'Must be on or off.',
    });
    expect((await store.set('canopySession.askWithOptions', false)).kind).toBe('saved');
    await store.flush();
    const again = new SettingsStore(file, allow);
    await again.load();
    expect(again.settings.canopySession.askWithOptions).toBe(false);
  });
});

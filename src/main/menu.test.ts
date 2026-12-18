import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it } from 'vitest';

import type { MenuCommand } from '../shared/api';
import { menuTemplate } from './menu';

function items(platform: NodeJS.Platform) {
  const sent: MenuCommand[] = [];
  const template = menuTemplate(platform, (c) => sent.push(c));
  const all: MenuItemConstructorOptions[] = [];
  const walk = (list: MenuItemConstructorOptions[]) => {
    for (const i of list) {
      all.push(i);
      if (Array.isArray(i.submenu)) walk(i.submenu);
    }
  };
  walk(template);
  const byLabel = (label: string) => {
    const found = all.find((i) => i.label === label);
    if (found === undefined) throw new Error(`no ${label}`);
    return found;
  };
  const click = (label: string) => {
    (byLabel(label).click as () => void)();
    return sent.at(-1);
  };
  return { template, all, byLabel, click };
}

describe('menuTemplate', () => {
  it('sends each Session command to the window', () => {
    const { click } = items('darwin');
    expect(click('New Shell')).toEqual({ kind: 'newShell' });
    expect(click('Close Tab')).toEqual({ kind: 'closeTab' });
    expect(click('Next Tab')).toEqual({ kind: 'tabStep', delta: 1 });
    expect(click('Previous Tab')).toEqual({ kind: 'tabStep', delta: -1 });
    expect(click('Claude')).toEqual({ kind: 'tabAt', index: 0 });
    expect(click('Files')).toEqual({ kind: 'tabAt', index: 2 });
    expect(click('Toggle Shells')).toEqual({ kind: 'togglePanel' });
  });

  it('uses ⌘ on macOS', () => {
    const { byLabel } = items('darwin');
    expect(byLabel('New Shell').accelerator).toBe('Cmd+T');
    expect(byLabel('Close Tab').accelerator).toBe('Cmd+W');
    expect(byLabel('Claude').accelerator).toBe('Cmd+1');
    expect(byLabel('Toggle Shells').accelerator).toBe('Cmd+J');
  });

  it('has an item for each top tab only: the shells are in their panel (2.10)', () => {
    const { all } = items('darwin');
    expect(all.filter((i) => /^Cmd\+\d$/.test(String(i.accelerator))).map((i) => i.label)).toEqual([
      'Claude',
      'Changes',
      'Files',
    ]);
  });

  it('leaves Ctrl+W, Ctrl+T and Ctrl+J to the shell on Linux', () => {
    const { byLabel, all } = items('linux');
    expect(byLabel('New Shell').accelerator).toBe('Ctrl+Shift+T');
    expect(byLabel('Close Tab').accelerator).toBe('Ctrl+Shift+W');
    expect(byLabel('Changes').accelerator).toBe('Alt+2');
    expect(byLabel('Files').accelerator).toBe('Alt+3');
    expect(byLabel('Toggle Shells').accelerator).toBe('Ctrl+Shift+J');
    expect(
      all.some((i) => ['Ctrl+W', 'CmdOrCtrl+W', 'Ctrl+J'].includes(String(i.accelerator))),
    ).toBe(false);
  });

  it('keeps an Edit menu, and has no item that closes the window', () => {
    for (const platform of ['darwin', 'linux'] as const) {
      const { template, all } = items(platform);
      expect(template.some((m) => m.role === 'editMenu' || m.label === 'Edit')).toBe(true);
      expect(all.some((i) => i.role === 'copy' || i.role === 'editMenu')).toBe(true);
      expect(all.some((i) => i.role === 'close' || i.role === 'fileMenu')).toBe(false);
    }
  });

  it('opens Settings with ⌘, in the app menu on macOS, and Ctrl+, in Edit on Linux (2.4)', () => {
    const mac = items('darwin');
    expect(mac.click('Settings…')).toEqual({ kind: 'settings' });
    expect(mac.byLabel('Settings…').accelerator).toBe('Cmd+,');
    expect(mac.byLabel('Canopy').submenu).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: 'Settings…' }), { role: 'quit' }]),
    );
    const linux = items('linux');
    expect(linux.byLabel('Settings…').accelerator).toBe('Ctrl+,');
    expect(linux.byLabel('Edit').submenu).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: 'Settings…' })]),
    );
  });

  it('opens Fly from Window, with ⌘⇧F on macOS and Ctrl+Shift+F on Linux (T7-59)', () => {
    const mac = items('darwin');
    expect(mac.click('Fly')).toEqual({ kind: 'fly' });
    expect(mac.byLabel('Fly').accelerator).toBe('Cmd+Shift+F');
    expect(mac.byLabel('Window').submenu).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: 'Fly' }), { role: 'minimize' }]),
    );
    const linux = items('linux');
    expect(linux.click('Fly')).toEqual({ kind: 'fly' });
    expect(linux.byLabel('Fly').accelerator).toBe('Ctrl+Shift+F');
    expect(linux.byLabel('Window').submenu).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: 'Fly' })]),
    );
    // No other item has the key on either platform.
    for (const { all } of [mac, linux])
      expect(
        all.filter((i) => /Shift\+F$/.test(String(i.accelerator))).map((i) => i.label),
      ).toEqual(['Fly']);
  });
});

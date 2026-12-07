/**
 * The app menu (sprint 2.1, P7): Electron's standard menus, plus a *Session* menu for the selected session's tabs.
 * The window does the work; the menu only sends it a `MenuCommand`.
 *
 * Electron's default menu closes the window on ⌘W, which in Canopy means quit. Here ⌘W closes the shell or the file
 * tab the user is in (maintainer, 2026-12-05; sprint 2.10, P3) and nothing else; quitting stays ⌘Q. ⌘J shows and
 * hides the shells' panel, as VS Code's panel (sprint 2.10, P2).
 *
 * On Linux, Ctrl+W, Ctrl+T and Ctrl+J belong to the shell in a terminal (delete a word, swap two letters, a new
 * line), so Canopy takes Ctrl+Shift+W, Ctrl+Shift+T and Ctrl+Shift+J, and Alt+1…3 for tabs, as Linux terminals do.
 */
import type { MenuItemConstructorOptions } from 'electron';

import type { MenuCommand } from '../shared/api';

/** The top tabs' names, in strip order (sprint 2.2 adds *Changes*, 2.3 *Files*); the shells moved to a panel (2.10). */
const TAB_NAMES = ['Claude', 'Changes', 'Files'];

export function menuTemplate(
  platform: NodeJS.Platform,
  send: (command: MenuCommand) => void,
): MenuItemConstructorOptions[] {
  const mac = platform === 'darwin';
  const item = (label: string, accelerator: string, command: MenuCommand) => ({
    label,
    accelerator,
    click: () => {
      send(command);
    },
  });
  const tabs = TAB_NAMES.map((name, i) =>
    item(name, `${mac ? 'Cmd' : 'Alt'}+${String(i + 1)}`, { kind: 'tabAt', index: i }),
  );
  const session: MenuItemConstructorOptions = {
    label: 'Session',
    submenu: [
      item('New Shell', mac ? 'Cmd+T' : 'Ctrl+Shift+T', { kind: 'newShell' }),
      item('Close Tab', mac ? 'Cmd+W' : 'Ctrl+Shift+W', { kind: 'closeTab' }),
      item('Toggle Shells', mac ? 'Cmd+J' : 'Ctrl+Shift+J', { kind: 'togglePanel' }),
      { type: 'separator' },
      item('Next Tab', 'Ctrl+Tab', { kind: 'tabStep', delta: 1 }),
      item('Previous Tab', 'Ctrl+Shift+Tab', { kind: 'tabStep', delta: -1 }),
      { type: 'separator' },
      ...tabs,
    ],
  };
  // No File menu and no window "close" item: both would put ⌘W (Ctrl+W) back on closing the window.
  const window: MenuItemConstructorOptions = {
    label: 'Window',
    submenu: mac
      ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
      : [{ role: 'minimize' }],
  };
  // *Settings…* (sprint 2.4): in the app menu on macOS, as Mac apps put it; at the end of Edit elsewhere.
  const settings = item('Settings…', mac ? 'Cmd+,' : 'Ctrl+,', { kind: 'settings' });
  const appMenu: MenuItemConstructorOptions = {
    label: 'Canopy',
    submenu: [
      { role: 'about' },
      { type: 'separator' },
      settings,
      { type: 'separator' },
      { role: 'services' },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      { type: 'separator' },
      { role: 'quit' },
    ],
  };
  const edit: MenuItemConstructorOptions = mac
    ? { role: 'editMenu' }
    : {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
          { type: 'separator' },
          settings,
        ],
      };
  return [...(mac ? [appMenu] : []), edit, session, { role: 'viewMenu' }, window];
}

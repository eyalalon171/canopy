/**
 * *Open in…* (sprint 2.1, P6, brief decision 6): the session's folder in the editor chosen in Settings (sprint 2.4,
 * P5). VS Code, Cursor and Zed are found the same way, or the user names a command of their own.
 *
 * On macOS an editor's app is found by the links it handles (`vscode://`, …) and opened with `open -a`: its command
 * (`code`, …) is only on the PATH if the user installed it from the editor, and isn't on every Mac (trial 2026-12-05,
 * for VS Code). Elsewhere, or with no app found, its command.
 */
import { execFile } from 'node:child_process';
import { access, constants, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';

import type { EditorChoice } from '../shared/api';
import { splitArgs } from './args';

const run = promisify(execFile);

export type KnownEditor = Exclude<EditorChoice, 'custom'>;

/** The editors Canopy knows: how each is named, and how it's found. */
export const EDITORS: readonly {
  readonly id: KnownEditor;
  readonly name: string;
  readonly protocol: string;
  readonly command: string;
}[] = [
  { id: 'vscode', name: 'VS Code', protocol: 'vscode://', command: 'code' },
  { id: 'cursor', name: 'Cursor', protocol: 'cursor://', command: 'cursor' },
  { id: 'zed', name: 'Zed', protocol: 'zed://', command: 'zed' },
];

export function editorName(choice: EditorChoice): string {
  return EDITORS.find((e) => e.id === choice)?.name ?? 'your editor';
}

/** Where an editor was found: its app (macOS) or its command. */
export interface FoundEditor {
  readonly app?: string;
  readonly command?: string;
}

export interface Launch {
  readonly file: string;
  readonly args: readonly string[];
}

/** The command that opens `folder` in a found editor, or undefined when it wasn't found. Never through a shell. */
export function editorLaunch(
  platform: NodeJS.Platform,
  found: FoundEditor,
  folder: string,
): Launch | undefined {
  if (platform === 'darwin' && found.app !== undefined) {
    return { file: '/usr/bin/open', args: ['-a', found.app, folder] };
  }
  if (found.command !== undefined) return { file: found.command, args: [folder] };
  return undefined;
}

/**
 * Looks for an editor without starting it: on macOS, the app that handles its links; otherwise (or if there's no app)
 * its command.
 */
export async function findEditor(
  platform: NodeJS.Platform,
  editor: KnownEditor,
  appForProtocol: (url: string) => Promise<string | undefined>,
  findExecutable: (command: string) => Promise<string | undefined>,
): Promise<FoundEditor> {
  const known = EDITORS.find((e) => e.id === editor);
  if (known === undefined) return {};
  if (platform === 'darwin') {
    const app = await appForProtocol(known.protocol);
    if (app !== undefined) return { app };
  }
  const command = await findExecutable(known.command);
  return command === undefined ? {} : { command };
}

/** Whether `path` is a file the user may run. */
export async function isExecutableFile(path: string): Promise<boolean> {
  try {
    if (!(await stat(path)).isFile()) return false;
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export type CustomLaunch =
  | { readonly kind: 'ok'; readonly launch: Launch }
  | { readonly kind: 'error'; readonly reason: string };

/**
 * A custom editor command (Settings): a program and its arguments, split without a shell, with `folder` added last.
 * The program is an absolute path to an executable file, or a name found on the login shell's PATH.
 */
export async function customLaunch(
  commandText: string,
  folder: string,
  findExecutable: (command: string) => Promise<string | undefined>,
): Promise<CustomLaunch> {
  const split = splitArgs(commandText);
  if (split.kind === 'error') return { kind: 'error', reason: split.reason };
  const [program, ...args] = split.args;
  if (program === undefined || program === '')
    return { kind: 'error', reason: 'Name a program to run.' };
  if (isAbsolute(program)) {
    return (await isExecutableFile(program))
      ? { kind: 'ok', launch: { file: program, args: [...args, folder] } }
      : { kind: 'error', reason: `${program} isn't a program Canopy can run.` };
  }
  if (program.includes('/')) {
    return { kind: 'error', reason: 'Give the program as a full path, or a name on your PATH.' };
  }
  const file = await findExecutable(program);
  return file === undefined
    ? { kind: 'error', reason: `\`${program}\` wasn't found on your PATH.` }
    : { kind: 'ok', launch: { file, args: [...args, folder] } };
}

/** Runs a launch. Resolves false when it fails. */
export async function launch(
  command: Launch,
  env: Readonly<Record<string, string>>,
): Promise<boolean> {
  try {
    await run(command.file, [...command.args], { env, timeout: 15_000 });
    return true;
  } catch (error) {
    console.error('Canopy: could not open the editor:', error);
    return false;
  }
}

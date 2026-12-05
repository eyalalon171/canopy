/**
 * *Open in VS Code* (sprint 2.1, P6, brief decision 6). VS Code only (maintainer, 2026-12-05).
 *
 * On macOS the app is found by the `vscode://` links it handles and opened with `open -a`: the `code` command is only
 * on the PATH if the user installed it from VS Code, and isn't on every Mac (trial 2026-12-05). Elsewhere, `code`.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Where VS Code was found: its app (macOS) or its `code` command. */
export interface VsCode {
  readonly app?: string;
  readonly code?: string;
}

export interface Launch {
  readonly file: string;
  readonly args: readonly string[];
}

/** The command that opens `folder` in VS Code, or undefined when VS Code wasn't found. Never through a shell. */
export function vsCodeLaunch(
  platform: NodeJS.Platform,
  vsCode: VsCode,
  folder: string,
): Launch | undefined {
  if (platform === 'darwin' && vsCode.app !== undefined) {
    return { file: '/usr/bin/open', args: ['-a', vsCode.app, folder] };
  }
  if (vsCode.code !== undefined) return { file: vsCode.code, args: [folder] };
  return undefined;
}

/**
 * Looks for VS Code without starting it: on macOS, the app that handles `vscode://` links; otherwise (or if there's
 * no app) the `code` command.
 */
export async function findVsCode(
  platform: NodeJS.Platform,
  appForProtocol: (url: string) => Promise<string | undefined>,
  findExecutable: (command: string) => Promise<string | undefined>,
): Promise<VsCode> {
  if (platform === 'darwin') {
    const app = await appForProtocol('vscode://');
    if (app !== undefined) return { app };
  }
  const code = await findExecutable('code');
  return code === undefined ? {} : { code };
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
    console.error('Canopy: could not open VS Code:', error);
    return false;
  }
}

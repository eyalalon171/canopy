/**
 * Where Canopy keeps its own data (ADR 0008), chosen before anything reads it (sprint 4.1, ADR 0016).
 *
 * - `CANOPY_USER_DATA_DIR` wins, packaged or not: tests and checks of a build keep their data apart from the user's.
 * - A packaged Canopy keeps Electron's folder, `Canopy` in the app data folder.
 * - An unpackaged run (`pnpm dev`, `pnpm start`) keeps `canopy-dev`. Its name used to be `canopy`, which on a
 *   case-insensitive disk is the same folder as a packaged `Canopy`'s, so a build and `pnpm dev` would have overwritten
 *   each other's `repos.json`, `sessions.json` and `settings.json`.
 */
import { join } from 'node:path';

export const DEV_DATA_FOLDER = 'canopy-dev';

/** The folder to use for `userData`, or `undefined` to keep Electron's own. */
export function userDataFolder(
  env: Readonly<Record<string, string | undefined>>,
  packaged: boolean,
  appData: string,
): string | undefined {
  const override = env['CANOPY_USER_DATA_DIR'];
  if (override !== undefined && override !== '') return override;
  return packaged ? undefined : join(appData, DEV_DATA_FOLDER);
}

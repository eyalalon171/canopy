/**
 * Canopy's workflow plugin (sprint 5.3): the plan-keeping steps (`/canopy:task`, `/canopy:sprint-start` and the
 * rest), shipped in Canopy's own files and passed to the sessions of a repo that turns *Workflow plugin* on. Nothing
 * is written to the repo or to the user's Claude Code settings.
 *
 * A packaged app keeps it in its resources, outside the asar archive, since `claude` reads it as plain files
 * (`electron-builder.yml`). An unpackaged run uses the repo's own `plugin/`, two folders up from `out/main/`.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Where the plugin's manifest sits inside its folder, as Claude Code looks for it. */
export const MANIFEST = join('.claude-plugin', 'plugin.json');

export interface PluginPlace {
  /** `app.isPackaged`. */
  readonly packaged: boolean;
  /** `process.resourcesPath`: a packaged app's resources. */
  readonly resourcesPath: string;
  /** The folder the main process's bundle runs from (`out/main` unpackaged). */
  readonly mainDir: string;
}

/** The plugin's folder for this run, whether or not it's there. */
export function workflowPluginDir(place: PluginPlace): string {
  return place.packaged
    ? join(place.resourcesPath, 'plugin')
    : resolve(place.mainDir, '..', '..', 'plugin');
}

/** The plugin's folder when its manifest is there; undefined otherwise, and the setting then adds nothing. */
export function findWorkflowPlugin(place: PluginPlace): string | undefined {
  const dir = workflowPluginDir(place);
  return existsSync(join(dir, MANIFEST)) ? dir : undefined;
}

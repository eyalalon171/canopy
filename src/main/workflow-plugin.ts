/**
 * Canopy's workflow plugin (sprint 5.3): the plan-keeping steps (`/canopy:task`, `/canopy:sprint-start` and the
 * rest), shipped in Canopy's own files and passed to the sessions of a repo that turns *Workflow plugin* on. Nothing
 * is written to the repo or to the user's Claude Code settings.
 *
 * A packaged app keeps it in its resources, outside the asar archive, since `claude` reads it as plain files
 * (`electron-builder.yml`). An unpackaged run uses the repo's own `plugin/`, two folders up from `out/main/`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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

// ---------------------------------------------------------------------------------------------------------------
// T5-134 (#222, #223): the plugin's skills, read from its `skills/*/SKILL.md` once Canopy finds it, so the session
// API refuses a first command that names none of them, and its instructions list them. Canopy's own session sent
// `/canopy:plan init` (the skill is `/canopy:plan-init`) to three repos, whose sessions sat idle on Claude Code's
// `Unknown command`, and the instructions named `/canopy:batch` alone.

/** One of the plugin's skills, as a session types it: `/canopy:<name>`. */
export interface PluginSkill {
  readonly name: string;
  /** Its description's first clause: up to its first ` — ` or `. `. */
  readonly use: string;
  /** `disable-model-invocation: true`: it runs only as a session's first command or the user's own typing. */
  readonly manual: boolean;
}

/** The keys of a SKILL.md's frontmatter, each a one-line value with any quotes taken off; empty when it has none. */
export function frontmatter(text: string): Readonly<Record<string, string>> {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return {};
  const keys: Record<string, string> = {};
  for (const line of lines.slice(1)) {
    if (line.trim() === '---') return keys;
    const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (match === null) continue;
    const raw = (match[2] ?? '').trim();
    keys[match[1] ?? ''] =
      raw.length >= 2 && (raw[0] === '"' || raw[0] === "'") && raw.endsWith(raw[0])
        ? raw.slice(1, -1)
        : raw;
  }
  return {}; // no closing `---`: not frontmatter
}

/** A description's first clause, which says what the skill is for. */
export function useOf(description: string): string {
  const ends = [description.indexOf(' — '), description.indexOf('. ')].filter((i) => i >= 0);
  const cut = ends.length === 0 ? description : description.slice(0, Math.min(...ends));
  return cut.trim().replace(/\.$/, '');
}

/** The skills in the plugin folder `dir`, by name; a skill whose SKILL.md can't be read is left out. */
export function readSkills(dir: string): readonly PluginSkill[] {
  const root = join(dir, 'skills');
  let folders: string[];
  try {
    folders = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  const skills: PluginSkill[] = [];
  for (const folder of folders) {
    let text: string;
    try {
      text = readFileSync(join(root, folder, 'SKILL.md'), 'utf8');
    } catch {
      continue;
    }
    const keys = frontmatter(text);
    skills.push({
      name: keys['name'] !== undefined && keys['name'] !== '' ? keys['name'] : folder,
      use: useOf(keys['description'] ?? ''),
      manual: keys['disable-model-invocation'] === 'true',
    });
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

let loaded: readonly PluginSkill[] = [];

/** Reads the skills of the plugin Canopy passes this run, once it's found; none when it isn't there. */
export function loadWorkflowSkills(dir: string | undefined): void {
  loaded = dir === undefined ? [] : readSkills(dir);
}

/** The skills of the plugin Canopy passes this run, as `loadWorkflowSkills` read them. */
export function workflowSkills(): readonly PluginSkill[] {
  return loaded;
}

/** The edits that make `a` into `b`: inserts, deletes and changes of one letter each. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length] ?? 0;
}

/** Lower case, letters and digits only: `plan_init`, `PlanInit` and `plan-init` are one name. */
const bare = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The skills `prompt`'s unknown `/canopy:` name most likely meant, nearest first: its next word joined on with a
 * hyphen (`/canopy:plan init`), the same name in another case or spelling, a name a letter or two off, then the
 * skills it starts (`/canopy:sprint`), else those it is part of or holds. Empty when none is near.
 */
export function nearestSkills(prompt: string, skills: readonly PluginSkill[]): readonly string[] {
  const [first = '', next] = prompt.trim().split(/\s+/);
  const name = first.slice('/canopy:'.length);
  const names = skills.map((s) => s.name);
  const joined = next === undefined ? undefined : `${name}-${next}`;
  for (const wanted of [joined, name])
    if (wanted !== undefined) {
      const same = names.find((n) => bare(n) === bare(wanted));
      if (same !== undefined) return [same];
    }
  if (name === '') return [];
  const scored = names.map((n) => ({ n, d: distance(bare(name), bare(n)) }));
  const best = Math.min(...scored.map((s) => s.d));
  if (best <= Math.max(2, Math.floor(name.length / 4)))
    return scored.filter((s) => s.d === best).map((s) => s.n);
  if (bare(name).length < 3) return [];
  const starts = names.filter((n) => bare(n).startsWith(bare(name)));
  if (starts.length > 0) return starts;
  return names.filter((n) => bare(n).includes(bare(name)) || bare(name).includes(bare(n)));
}

/**
 * Why `prompt` can't run as a first command, or undefined: one that starts with `/canopy:` names none of `skills`.
 * Canopy checks only a prompt it passes the plugin to; with no skills read, it checks nothing.
 */
export function unknownSkill(prompt: unknown, skills: readonly PluginSkill[]): string | undefined {
  if (typeof prompt !== 'string' || skills.length === 0) return undefined;
  const first = prompt.trim().split(/\s/)[0] ?? '';
  if (!first.startsWith('/canopy:')) return undefined;
  if (skills.some((s) => `/canopy:${s.name}` === first)) return undefined;
  const near = nearestSkills(prompt, skills).map((n) => `\`/canopy:${n}\``);
  const meant =
    near.length === 0
      ? ''
      : ` Did you mean ${near.length === 1 ? (near[0] ?? '') : `${near.slice(0, -1).join(', ')} or ${near.at(-1) ?? ''}`}?`;
  return (
    `\`${first}\` is none of Canopy's workflow skills, and its session would stop on Claude Code's Unknown command: ` +
    `nothing was asked.${meant} The skills: ${skills.map((s) => `\`/canopy:${s.name}\``).join(', ')}.`
  );
}

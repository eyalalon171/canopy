import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { findWorkflowPlugin, MANIFEST, workflowPluginDir } from './workflow-plugin';

describe('workflowPluginDir', () => {
  it("is in a packaged app's resources, and in the repo's plugin/ when unpackaged", () => {
    expect(
      workflowPluginDir({
        packaged: true,
        resourcesPath: '/Canopy.app/Contents/Resources',
        mainDir: '/x',
      }),
    ).toBe('/Canopy.app/Contents/Resources/plugin');
    expect(
      workflowPluginDir({
        packaged: false,
        resourcesPath: '/electron/Resources',
        mainDir: '/src/canopy/out/main',
      }),
    ).toBe('/src/canopy/plugin');
  });
});

describe('findWorkflowPlugin', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  });

  it('finds the folder only when its manifest is there', () => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-plugin-'));
    const place = { packaged: true, resourcesPath: dir, mainDir: '/x' };
    expect(findWorkflowPlugin(place)).toBeUndefined();
    mkdirSync(join(dir, 'plugin', '.claude-plugin'), { recursive: true });
    writeFileSync(join(dir, 'plugin', MANIFEST), '{}');
    expect(findWorkflowPlugin(place)).toBe(join(dir, 'plugin'));
  });

  it("finds this repo's own plugin from out/main", () => {
    const repoRoot = join(__dirname, '..', '..');
    expect(
      findWorkflowPlugin({
        packaged: false,
        resourcesPath: '/none',
        mainDir: join(repoRoot, 'out', 'main'),
      }),
    ).toBe(join(repoRoot, 'plugin'));
  });
});

// The plugin's own files (sprint 5.3, P2 and P3): what Canopy ships, generic and not this repo's.
describe("the workflow plugin's files", () => {
  const root = join(__dirname, '..', '..');
  const plugin = join(root, 'plugin');
  const SKILLS = [
    'task',
    'sprint-plan',
    'sprint-start',
    'sprint-resume',
    'sprint-close',
    'interview',
    'commit-message',
    'worktree',
    'plan-init', // sprint 5.9
    'batch', // sprint 5.18
    'plan-batch', // T5-113
  ];

  /** Every text file in the plugin, relative to it. */
  const files = (dir = plugin): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? files(path) : [relative(plugin, path)];
    });

  it("has a manifest named canopy whose version is Canopy's", () => {
    const manifest = JSON.parse(readFileSync(join(plugin, MANIFEST), 'utf8')) as Record<
      string,
      unknown
    >;
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
    expect(manifest['name']).toBe('canopy');
    expect(manifest['version']).toBe(pkg.version);
  });

  it('has the workflow steps as skills, each named for its folder and reading the conventions', () => {
    expect(readdirSync(join(plugin, 'skills')).sort()).toEqual([...SKILLS].sort());
    for (const skill of SKILLS) {
      const text = readFileSync(join(plugin, 'skills', skill, 'SKILL.md'), 'utf8');
      expect(text.startsWith('---\n'), skill).toBe(true);
      expect(text, skill).toMatch(new RegExp(`^name: ${skill}$`, 'm'));
      expect(text, skill).toMatch(/^description: \S/m);
      expect(text, skill).toContain('${CLAUDE_PLUGIN_ROOT}/reference/conventions.md');
    }
  });

  it('names only files it has, and its own commands with their prefix', () => {
    for (const file of files()) {
      const text = readFileSync(join(plugin, file), 'utf8');
      for (const [, path] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+[\w-])/g))
        expect(existsSync(join(plugin, path ?? '')), `${file} names ${path ?? ''}`).toBe(true);
      // The skills name each other with the prefix: a bare name loses to a repo's own command of that name
      // (sprint 5.3 Log). The README explains the clash, so it names the bare form.
      if (file === 'README.md') continue;
      for (const skill of SKILLS)
        expect(text, file).not.toMatch(new RegExp(`(^|[\\s\`(])/${skill}\\b`, 'm'));
    }
  });

  // Sprint 5.18: a status with no mark doesn't read (`docs/plan-format.md`, *Status marks*), so a skill never writes
  // one starting with the arrow: three rows read `→ sprint 5.18` and *Plans* couldn't read them.
  it('writes a status that names a sprint after its mark', () => {
    for (const file of files()) {
      const text = readFileSync(join(plugin, file), 'utf8');
      for (const [, span] of text.matchAll(/`([^`\n]*→ sprint[^`\n]*)`/g))
        expect(span, `${file}: \`${span ?? ''}\``).toMatch(/^(⚪|🟡|🟢|⏸|✖) → sprint/u);
    }
  });

  it("holds none of this repo's own rules", () => {
    const own: readonly RegExp[] = [
      /\bpnpm (check|ci:local|e1|e2e|dev|dist)\b/, // this repo's scripts
      /\bADRs? ?\d{4}|adr\/\d{4}/i, // its decision records by number
      /\bmaintainer\b/i, // its CLAUDE.md's dated rules
      /\bretro\)/, // "(…, sprint 2.4 retro)"
      /CANOPY_/, // its environment variables
      /\bsrc\/(main|renderer|shared|preload)\b|\be2e\/|tools\/e1-harness/, // its code
      /\.claude\/commands/, // its own commands
      /\/(Users|home)\/(?!<)/, // a real home folder
    ];
    for (const file of files()) {
      const text = readFileSync(join(plugin, file), 'utf8');
      for (const rule of own) expect(text, `${file} ${String(rule)}`).not.toMatch(rule);
    }
  });
});

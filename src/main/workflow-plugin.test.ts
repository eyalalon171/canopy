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
import { join, relative, resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  findWorkflowPlugin,
  frontmatter,
  MANIFEST,
  nearestSkills,
  readSkills,
  unknownSkill,
  useOf,
  workflowPluginDir,
  type PluginSkill,
} from './workflow-plugin';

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
    'record', // sprint 5.27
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
    const hits = files().flatMap((file) =>
      ownWords(readFileSync(join(plugin, file), 'utf8')).map(
        (hit) => `${file}:${String(hit.line)} ${hit.word}`,
      ),
    );
    expect(hits).toEqual([]);
  });

  // Sprint 5.28 (#164): the guard finds a planted line of this repo's tools, and lets an example through.
  it("names a line of this repo's tools or paths, and passes one marked as an example", () => {
    expect(ownWords('Run the check.\nThen `pnpm ci:report` on the head.\n')).toEqual([
      { line: 2, word: 'pnpm' },
      { line: 2, word: 'ci:report' },
    ]);
    expect(
      ownWords('a repo under `canopy-e1/`\nits `e2e/` specs\nthe `.canopy/setup.sh` script'),
    ).toEqual([
      { line: 1, word: 'canopy-e1' },
      { line: 2, word: 'e2e/' },
      { line: 3, word: '.canopy/' },
    ]);
    // Marked: "for example", "e.g." or "such as" on the line or the one before it, or a list of several
    // tools' commands.
    expect(ownWords('the install command, for example `pnpm install`')).toEqual([]);
    expect(ownWords('the install command, for\nexample `pnpm install`')).toEqual([]);
    expect(
      ownWords(
        'the lockfile frozen: `pnpm install --frozen-lockfile`, `npm ci`, `uv sync --frozen`',
      ),
    ).toEqual([]);
    // What is never an example: a dated rule, the app's own environment, a real home folder.
    expect(ownWords('for example, the maintainer said so')).toEqual([
      { line: 1, word: 'maintainer' },
    ]);
  });
});

/** Words that are this repo's own, never an example (sprint 5.3, T5-26). */
const NEVER: readonly RegExp[] = [
  /\bADRs? ?\d{4}|adr\/\d{4}/i, // its decision records by number
  /\bmaintainer\b/i, // its CLAUDE.md's dated rules
  /\bretro\)/, // "(…, sprint 2.4 retro)"
  /CANOPY_\w*/, // its environment variables
  /\.claude\/commands/, // its own commands
  /\/(Users|home)\/(?!<)/, // a real home folder
];

/** This repo's tools and paths (sprint 5.28, #164): allowed only on a line marked as an example. */
const OWN: readonly RegExp[] = [
  /\bpnpm\b/, // its package manager and scripts
  /\bci:(report|local)\b/, // its gate
  /canopy-e1/, // its trial folders
  /(?<![\w/])e2e\//, // its end-to-end tests
  /\bsrc\/(main|renderer|shared|preload)\b|tools\/e1-harness/, // its code
  /\.canopy\//, // its setup script
  /\bdocs\/(batches|adr|sprints\/phase-\d)/, // its own docs
];

const EXAMPLE = /\bfor example\b|\be\.g\.|\bsuch as\b/i;

/** A line that lists commands of several tools (`npm ci`, `uv sync`, …) is an example of each. */
const severalTools = (line: string): boolean =>
  new Set([...line.matchAll(/`([\w.-]+)[^`]*`/g)].map(([, tool]) => tool)).size >= 3;

/** The words of this repo's own in a plugin file, each with its line (from 1). */
function ownWords(text: string): { line: number; word: string }[] {
  const lines = text.split('\n');
  return lines.flatMap((line, i) => {
    const marked = EXAMPLE.test(`${lines[i - 1] ?? ''} ${line}`) || severalTools(line);
    return [...NEVER, ...(marked ? [] : OWN)].flatMap((rule) => {
      const found = rule.exec(line);
      return found === null ? [] : [{ line: i + 1, word: found[0] }];
    });
  });
}

// T5-134 (#222, #223): the plugin's skills, read from its SKILL.md files.
describe("the plugin's skills (T5-134)", () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it("reads a SKILL.md's frontmatter: one-line values, quotes taken off, nothing without the closing ---", () => {
    expect(
      frontmatter(
        '---\nname: plan-init\ndescription: Start a plan: for a repo. More.\nargument-hint: "[path]"\ndisable-model-invocation: true\n---\n\nname: body\n',
      ),
    ).toEqual({
      name: 'plan-init',
      description: 'Start a plan: for a repo. More.',
      'argument-hint': '[path]',
      'disable-model-invocation': 'true',
    });
    expect(frontmatter('---\nname: x\n')).toEqual({});
    expect(frontmatter('name: x\n---\n')).toEqual({});
  });

  it("takes a description's first clause as its use", () => {
    expect(useOf('Open a sprint — or start one. Reads the plan.')).toBe('Open a sprint');
    expect(useOf('Resume an open sprint. Then more — and more.')).toBe('Resume an open sprint');
    expect(useOf("List tasks (Canopy's plan format).")).toBe("List tasks (Canopy's plan format)");
    expect(useOf('')).toBe('');
  });

  it('reads every skill of the plugin Canopy ships, each with its use, and which only a first command runs', () => {
    const dir = resolve(__dirname, '..', '..', 'plugin');
    const skills = readSkills(dir);
    const folders = readdirSync(join(dir, 'skills')).filter((f) =>
      existsSync(join(dir, 'skills', f, 'SKILL.md')),
    );
    expect(skills.map((s) => s.name)).toEqual([...folders].sort((a, b) => a.localeCompare(b)));
    for (const skill of skills) expect(skill.use).not.toBe('');
    expect(skills.find((s) => s.name === 'plan-init')).toMatchObject({
      use: 'Start a plan for a repo that has none',
      manual: true,
    });
    expect(skills.find((s) => s.name === 'task')?.manual).toBe(false);
    // Sprint 5.27: other skills and a session run it, not only a first command.
    expect(skills.find((s) => s.name === 'record')).toMatchObject({
      use: 'Record an event in the plan by its recording rules',
      manual: false,
    });
  });

  it("names a skill by its frontmatter's name, else its folder, and leaves out a folder with no SKILL.md", () => {
    const dir = mkdtempSync(join(tmpdir(), 'canopy-skills-'));
    made.push(dir);
    for (const [folder, text] of [
      ['one', '---\nname: first\ndescription: Do one. More.\n---\n'],
      ['two', '---\ndescription: Do two\n---\n'],
    ] as const) {
      mkdirSync(join(dir, 'skills', folder), { recursive: true });
      writeFileSync(join(dir, 'skills', folder, 'SKILL.md'), text);
    }
    mkdirSync(join(dir, 'skills', 'empty'));
    expect(readSkills(dir)).toEqual([
      { name: 'first', use: 'Do one', manual: false },
      { name: 'two', use: 'Do two', manual: false },
    ]);
    expect(readSkills(join(dir, 'nowhere'))).toEqual([]);
  });

  const skills: PluginSkill[] = [
    'batch',
    'commit-message',
    'interview',
    'plan-batch',
    'plan-init',
    'record',
    'sprint-close',
    'sprint-plan',
    'sprint-resume',
    'sprint-start',
    'task',
    'worktree',
  ].map((name) => ({ name, use: '', manual: false }));

  it.each([
    ['/canopy:plan init', ['plan-init']],
    ['/canopy:plan_init', ['plan-init']],
    ['/canopy:PlanInit docs/roadmap.md', ['plan-init']],
    ['/canopy:sprint start 1.2', ['sprint-start']],
    ['/canopy:tasks start T1-1', ['task']],
    ['/canopy:worktre T1-1', ['worktree']],
    ['/canopy:recor a reply came to T1-2', ['record']], // sprint 5.27
    ['/canopy:commit', ['commit-message']],
    ['/canopy:plan', ['plan-batch', 'plan-init']],
    ['/canopy:deploy now', []],
    ['/canopy:a', []],
  ])('names the skill %s most likely meant', (prompt, near) => {
    expect(nearestSkills(prompt, skills)).toEqual(near);
  });

  it('refuses only a /canopy: name none of the skills has, and checks nothing with no skills read', () => {
    expect(unknownSkill('/canopy:task start T1-1', skills)).toBeUndefined();
    expect(unknownSkill('  /canopy:batch T1-1', skills)).toBeUndefined();
    expect(unknownSkill('fix /canopy:nothing', skills)).toBeUndefined();
    expect(unknownSkill(42, skills)).toBeUndefined();
    expect(unknownSkill('/canopy:plan init', [])).toBeUndefined();
    expect(unknownSkill('/canopy:deploy now', skills)).toBe(
      "`/canopy:deploy` is none of Canopy's workflow skills, and its session would stop on Claude Code's Unknown command: nothing was asked. The skills: " +
        skills.map((s) => `\`/canopy:${s.name}\``).join(', ') +
        '.',
    );
    expect(unknownSkill('/canopy:plan', skills)).toContain(
      'Did you mean `/canopy:plan-batch` or `/canopy:plan-init`?',
    );
  });
});

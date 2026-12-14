/**
 * Canopy's plan format (sprint 5.1, P3; `docs/plan-format.md`, ADR 0018): plain functions from a roadmap's text and
 * its sprint files' text to a plan. Tables are read by their header names, so columns may move and unknown ones are
 * ignored. A row that can't be read becomes a problem with its line, and every other row is still read.
 */
import { posix } from 'node:path';

import type {
  Plan,
  PlanChange,
  PlanDeferred,
  PlanMark,
  PlanPhase,
  PlanProblem,
  PlanProgress,
  PlanStep,
  PlanSprint,
  PlanStatus,
  PlanTask,
} from '../../shared/plan';
import { isSprintId, SPRINT_ID, sprintBranch } from '../../shared/plan';
import { isSafeRelativePath } from '../changes';

const MARKS: ReadonlyMap<string, PlanMark> = new Map([
  ['⚪', 'planned'],
  ['🟡', 'in-progress'],
  ['🟢', 'done'],
  ['⏸', 'on-hold'],
  ['✖', 'dropped'],
]);

/** The roadmap's sections Canopy reads, by their heading in lower case. */
const SECTIONS = ['phase overview', 'execution queue', 'phases', 'deferred', 'changelog'] as const;
type Section = (typeof SECTIONS)[number];

/** True when a file's headings are the format's: what makes Canopy offer the source (P4). */
export function looksLikeCanopyFormat(text: string): boolean {
  const headings = new Set(
    lines(text)
      .map((line) => /^##\s+(.+?)\s*#*\s*$/.exec(line)?.[1]?.toLowerCase())
      .filter((heading) => heading !== undefined),
  );
  return headings.has('phase overview') && headings.has('execution queue');
}

function lines(text: string): string[] {
  return text.replace(/^\uFEFF/, '').split(/\r?\n/);
}

/** A cell's status, or undefined when it doesn't start with a known mark. */
export function parseStatus(cell: string): PlanStatus | undefined {
  // ⏸ and ✖ are often followed by the emoji variation selector.
  const text = cell.replace(/️/g, '').trim();
  for (const [mark, kind] of MARKS) {
    if (text.startsWith(mark)) return { mark: kind, note: text.slice(mark.length).trim() };
  }
  return undefined;
}

/** A table row's cells: split on `|` that isn't escaped, the outer pipes dropped, `\|` read as `|`. */
export function splitRow(line: string): string[] {
  let body = line.trim();
  if (body.startsWith('|')) body = body.slice(1);
  if (body.endsWith('|') && !body.endsWith('\\|')) body = body.slice(0, -1);
  const cells: string[] = [];
  let cell = '';
  for (let i = 0; i < body.length; i += 1) {
    const char = body.charAt(i);
    if (char === '\\' && body[i + 1] === '|') {
      cell += '|';
      i += 1;
    } else if (char === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells;
}

const isSeparator = (line: string) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line);

interface Table {
  /** Header names in lower case. */
  readonly header: readonly string[];
  readonly headerLine: number;
  readonly rows: readonly { readonly cells: readonly string[]; readonly line: number }[];
}

/** A block of the roadmap: its section, its phase heading if under *Phases*, and its tables and headings. */
interface Block {
  readonly kind: 'table' | 'heading' | 'item';
  readonly section: Section | undefined;
  readonly line: number;
  readonly table?: Table;
  /** A third-level heading's text, or a list item's text. */
  readonly text?: string;
}

/** Walks the roadmap into tables, third-level headings and top-level list items, by section. */
function blocks(text: string): Block[] {
  const all = lines(text);
  const out: Block[] = [];
  let section: Section | undefined;
  let fence: string | undefined;
  let item: { text: string; line: number } | undefined;
  const endItem = () => {
    if (item !== undefined) out.push({ kind: 'item', section, line: item.line, text: item.text });
    item = undefined;
  };
  for (let i = 0; i < all.length; i += 1) {
    const line = all[i] ?? '';
    const number = i + 1;
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence !== undefined) {
      if (fenceMatch?.[1]?.startsWith(fence)) fence = undefined;
      continue;
    }
    if (fenceMatch) {
      endItem();
      fence = fenceMatch[1];
      continue;
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      endItem();
      const level = heading[1]?.length ?? 0;
      const title = heading[2] ?? '';
      if (level <= 2) {
        const name = title.toLowerCase();
        section =
          level === 2 && (SECTIONS as readonly string[]).includes(name)
            ? (name as Section)
            : undefined;
      } else if (level === 3) {
        out.push({ kind: 'heading', section, line: number, text: title });
      }
      continue;
    }
    if (/^\s*\|/.test(line) && isSeparator(all[i + 1] ?? '') && !isSeparator(line)) {
      endItem();
      const header = splitRow(line).map((name) => name.toLowerCase());
      const rows: { cells: string[]; line: number }[] = [];
      let j = i + 2;
      while (j < all.length && /^\s*\|/.test(all[j] ?? '')) {
        rows.push({ cells: splitRow(all[j] ?? ''), line: j + 1 });
        j += 1;
      }
      out.push({
        kind: 'table',
        section,
        line: number,
        table: { header, headerLine: number, rows },
      });
      i = j - 1;
      continue;
    }
    const listItem = /^[-*+]\s+(.*)$/.exec(line);
    if (listItem) {
      endItem();
      item = { text: listItem[1]?.trim() ?? '', line: number };
      continue;
    }
    if (item !== undefined && /^\s+\S/.test(line)) {
      item.text += ` ${line.trim()}`;
      continue;
    }
    endItem();
  }
  endItem();
  return out;
}

/** Reads a table's rows by column name; a row with the wrong number of cells, or a missing required cell, is a problem. */
function readRows(
  table: Table,
  required: readonly string[],
  problem: (line: number, message: string) => void,
): { get: (name: string) => string; line: number }[] {
  const missing = required.filter((name) => !table.header.includes(name));
  if (missing.length > 0) {
    problem(
      table.headerLine,
      `couldn't read the table: it has no ${missing.map((m) => `“${m}”`).join(' or ')} column`,
    );
    return [];
  }
  const rows: { get: (name: string) => string; line: number }[] = [];
  for (const row of table.rows) {
    if (row.cells.length !== table.header.length) {
      problem(
        row.line,
        `couldn't read row: it has ${String(row.cells.length)} cells, the table has ${String(table.header.length)}`,
      );
      continue;
    }
    rows.push({
      get: (name) => row.cells[table.header.indexOf(name)] ?? '',
      line: row.line,
    });
  }
  return rows;
}

const PHASE_HEADING = /^(\d+)\s*[—–-]\s*(.+)$/;
const CHANGE_HEADING = /^(\d{4}-\d{2}-\d{2})\s*[—–-]\s*(.*)$/;
const SPRINT_LINK = new RegExp(`^\\[(${SPRINT_ID})\\s+([^\\]]+)\\]\\(([^)\\s]+)\\)`);
const SPRINT_PLAIN = new RegExp(`^(${SPRINT_ID})\\s+(.+)$`);
const TASK_ID = /^T(\d+)-(\d+)$/;

interface SprintCell {
  readonly id: string;
  readonly slug: string;
  readonly file?: string;
}

/** Reads a roadmap's text (`file` is its path in the repo, for links and problems). */
export function parseRoadmap(text: string, file: string): Plan {
  const problems: PlanProblem[] = [];
  const all = blocks(text);
  // A row that can't be read keeps its cells, so an overlay can tell it from a row a branch deleted.
  const cellsAt = new Map(
    all.flatMap((block) => block.table?.rows.map((row) => [row.line, row.cells] as const) ?? []),
  );
  const problem = (line: number, message: string) => {
    const cells = cellsAt.get(line);
    problems.push({ file, line, message, ...(cells === undefined ? {} : { cells }) });
  };
  const phases: PlanPhase[] = [];
  const tasks: PlanTask[] = [];
  const deferred: PlanDeferred[] = [];
  const changelog: PlanChange[] = [];
  interface SprintRow {
    cell: SprintCell;
    status: PlanStatus;
    notes: string;
    line: number;
  }
  const queued: SprintRow[] = [];
  const inPhases: (SprintRow & { phase: string })[] = [];

  const sprintCell = (cell: string, line: number): SprintCell | undefined => {
    const linked = SPRINT_LINK.exec(cell);
    if (linked) {
      const href = decodeURI(linked[3] ?? '');
      const joined = posix.normalize(posix.join(posix.dirname(file), href));
      if (!isSafeRelativePath(joined)) {
        problem(line, `couldn't read row: its link “${href}” leaves the repo`);
        return undefined;
      }
      return { id: linked[1] ?? '', slug: (linked[2] ?? '').trim(), file: joined };
    }
    const plain = SPRINT_PLAIN.exec(cell);
    if (plain) return { id: plain[1] ?? '', slug: (plain[2] ?? '').trim() };
    problem(line, `couldn't read row: “${cell}” isn't a sprint (“<phase>.<n>[.<n>…] <slug>”)`);
    return undefined;
  };
  const status = (cell: string, line: number): PlanStatus | undefined => {
    const read = parseStatus(cell);
    if (read === undefined)
      problem(line, `couldn't read row: its status “${cell}” has no ⚪ 🟡 🟢 ⏸ ✖ mark`);
    return read;
  };

  let phase: string | undefined;
  let change: { date: string; title: string; items: string[]; line: number } | undefined;
  const endChange = () => {
    if (change !== undefined) changelog.push(change);
    change = undefined;
  };
  for (const block of all) {
    if (block.section !== 'changelog') endChange();
    if (block.section !== 'phases') phase = undefined;
    if (block.kind === 'heading') {
      if (block.section === 'phases') {
        const match = PHASE_HEADING.exec(block.text ?? '');
        phase = match?.[1];
        if (match === null)
          problem(block.line, `couldn't read heading “${block.text ?? ''}”: not “<n> — <name>”`);
      } else if (block.section === 'changelog') {
        endChange();
        const match = CHANGE_HEADING.exec(block.text ?? '');
        if (match === null)
          problem(
            block.line,
            `couldn't read heading “${block.text ?? ''}”: not “<YYYY-MM-DD> — <title>”`,
          );
        else
          change = {
            date: match[1] ?? '',
            title: (match[2] ?? '').trim(),
            items: [],
            line: block.line,
          };
      }
      continue;
    }
    if (block.kind === 'item') {
      if (block.section === 'changelog' && change !== undefined)
        change.items.push(block.text ?? '');
      continue;
    }
    const table = block.table;
    if (table === undefined) continue;
    switch (block.section) {
      case 'phase overview':
        for (const row of readRows(table, ['#', 'phase', 'status'], problem)) {
          const number = row.get('#');
          if (!/^\d+$/.test(number)) {
            problem(row.line, `couldn't read row: “${number}” isn't a phase number`);
            continue;
          }
          const read = status(row.get('status'), row.line);
          if (read === undefined) continue;
          phases.push({
            number,
            name: row.get('phase'),
            status: read,
            doneWhen: row.get('done when'),
            ships: row.get('ships'),
            line: row.line,
          });
        }
        break;
      case 'execution queue':
        for (const row of readRows(table, ['sprint', 'status'], problem)) {
          const cell = sprintCell(row.get('sprint'), row.line);
          const read = status(row.get('status'), row.line);
          if (cell === undefined || read === undefined) continue;
          queued.push({ cell, status: read, notes: row.get('notes'), line: row.line });
        }
        break;
      case 'phases':
        if (phase === undefined) break;
        if (table.header.includes('id')) {
          for (const row of readRows(table, ['id', 'task', 'status'], problem)) {
            const id = row.get('id');
            if (!TASK_ID.test(id)) {
              problem(row.line, `couldn't read row: “${id}” isn't a task id (“T<phase>-<n>”)`);
              continue;
            }
            const read = status(row.get('status'), row.line);
            if (read === undefined) continue;
            const issues = issueNumbers(row.get('source'));
            tasks.push({
              id,
              phase,
              text: row.get('task'),
              status: read,
              next: row.get('next step'),
              ...(issues.length > 0 ? { issues } : {}),
              line: row.line,
            });
          }
        } else if (table.header.includes('sprint')) {
          for (const row of readRows(table, ['sprint', 'status'], problem)) {
            const cell = sprintCell(row.get('sprint'), row.line);
            const read = status(row.get('status'), row.line);
            if (cell === undefined || read === undefined) continue;
            inPhases.push({ cell, status: read, notes: row.get('focus'), line: row.line, phase });
          }
        }
        break;
      case 'deferred':
        for (const row of readRows(table, ['item', 'trigger'], problem)) {
          deferred.push({ item: row.get('item'), trigger: row.get('trigger'), line: row.line });
        }
        break;
      default:
        break;
    }
  }
  endChange();

  // Sprints: the queue's order and status, filled in from the phase tables; then sprints only a phase table lists.
  const sprints: PlanSprint[] = [];
  const seen = new Set<string>();
  const fromPhase = new Map(inPhases.map((row) => [row.cell.id, row]));
  const make = (
    row: SprintRow,
    other: SprintRow | undefined,
    queue: number | undefined,
  ): PlanSprint => {
    const file = row.cell.file ?? other?.cell.file;
    return {
      id: row.cell.id,
      slug: row.cell.slug,
      phase: row.cell.id.split('.')[0] ?? '',
      status: row.status,
      notes: row.notes || (other?.notes ?? ''),
      ...(queue === undefined ? {} : { queue }),
      ...(file === undefined ? {} : { file }),
      branch: sprintBranch(row.cell.id, row.cell.slug),
      line: row.line,
    };
  };
  for (const row of queued) {
    if (seen.has(row.cell.id)) {
      problem(row.line, `sprint ${row.cell.id} is in the queue twice`);
      continue;
    }
    seen.add(row.cell.id);
    sprints.push(make(row, fromPhase.get(row.cell.id), sprints.length));
  }
  const phaseSeen = new Set<string>();
  for (const row of inPhases) {
    if (phaseSeen.has(row.cell.id))
      problem(row.line, `sprint ${row.cell.id} is listed twice in the phases`);
    phaseSeen.add(row.cell.id);
    if (seen.has(row.cell.id)) continue;
    seen.add(row.cell.id);
    sprints.push(make(row, undefined, undefined));
  }
  const taskSeen = new Set<string>();
  const uniqueTasks = tasks.filter((task) => {
    if (taskSeen.has(task.id)) {
      problem(task.line, `task ${task.id} is listed twice`);
      return false;
    }
    taskSeen.add(task.id);
    return true;
  });

  return { phases, sprints, tasks: uniqueTasks, deferred, changelog, problems };
}

/**
 * The issues a task's *Source* cell names: each `#<n>` (sprint 5.8). Only that cell counts: others cite pull requests
 * the same way (`Done in #11`), from the same numbers on GitHub.
 */
export function issueNumbers(cell: string): number[] {
  const found = [...cell.matchAll(/(?<![\w&/#])#(\d{1,9})\b/g)].map((m) => Number(m[1]));
  return [...new Set(found)].filter((n) => n > 0);
}

/** What a sprint file gives its sprint: its branch if it names one, its progress, and the issues it lists. */
export interface SprintFileRead {
  readonly branch?: string;
  readonly progress: PlanProgress;
  /** Front matter's `issues:` (sprint 5.8), as `[12, 15]` or a list below it; absent when none. */
  readonly issues?: readonly number[];
  /** Front matter's `depends_on:` (sprint 5.7), the sprint ids it names; absent when none. */
  readonly dependsOn?: readonly string[];
  /** Front matter's `touches:` (sprint 5.12), the files and folders (ending in `/`) it lists; absent when none. */
  readonly touches?: readonly string[];
}

/** A front matter value without its quotes and `# comment`. */
function frontValue(raw: string): string {
  return raw
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^["']|["']$/g, '');
}

/** Reads a sprint file: front matter's `branch:`, the *Plan*'s checkboxes and the *Log*'s last entry. */
export function parseSprintFile(text: string): SprintFileRead {
  const all = lines(text);
  let branch: string | undefined;
  const issues: number[] = [];
  const dependsOn: string[] = [];
  const touches: string[] = [];
  let start = 0;
  if (all[0]?.trim() === '---') {
    const end = all.findIndex((line, i) => i > 0 && line.trim() === '---');
    if (end > 0) {
      let inIssues = false;
      let inDepends = false;
      let inTouches = false;
      for (const line of all.slice(1, end)) {
        const item = /^\s+-\s*(.*)$/.exec(line);
        if (inIssues && item) {
          issues.push(...numbersIn(frontValue(item[1] ?? '')));
          continue;
        }
        if (inDepends && item) {
          dependsOn.push(...sprintIdsIn(frontValue(item[1] ?? '')));
          continue;
        }
        if (inTouches && item) {
          touches.push(...pathsIn(item[1] ?? ''));
          continue;
        }
        inIssues = false;
        inDepends = false;
        inTouches = false;
        const touched = /^touches:\s*(.*)$/.exec(line);
        if (touched) {
          const value = touched[1]?.replace(/\s+#.*$/, '').trim() ?? '';
          if (value === '') inTouches = true;
          else touches.push(...pathsIn(value));
        }
        const depends = /^depends_on:\s*(.*)$/.exec(line);
        if (depends) {
          const value = frontValue(depends[1] ?? '');
          if (value === '') inDepends = true;
          else dependsOn.push(...sprintIdsIn(value));
        }
        const match = /^branch:\s*(.*)$/.exec(line);
        if (match) {
          const value = frontValue(match[1] ?? '');
          if (value !== '') branch = value;
        }
        const listed = /^issues:\s*(.*)$/.exec(line);
        if (listed) {
          const value = frontValue(listed[1] ?? '');
          if (value === '') inIssues = true;
          else issues.push(...numbersIn(value));
        }
      }
      start = end + 1;
    }
  }
  let section = '';
  let fence: string | undefined;
  let done = 0;
  let total = 0;
  const steps: PlanStep[] = []; // 7.7, P4
  let lastLog: string | undefined;
  let inLogItem = false;
  for (const line of all.slice(start)) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence !== undefined) {
      if (fenceMatch?.[1]?.startsWith(fence)) fence = undefined;
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      inLogItem = false;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      if ((heading[1]?.length ?? 0) <= 2) section = (heading[2] ?? '').toLowerCase();
      inLogItem = false;
      continue;
    }
    if (section === 'plan') {
      const box = /^\s*[-*+]\s+\[([ xX])\]\s*(.*)$/.exec(line);
      if (box) {
        total += 1;
        if (box[1] !== ' ') done += 1;
        steps.push({ text: (box[2] ?? '').trim(), done: box[1] !== ' ' });
      }
    } else if (section === 'log') {
      const item = /^[-*+]\s+(.*)$/.exec(line);
      if (item) {
        lastLog = item[1]?.trim() ?? '';
        inLogItem = true;
      } else if (inLogItem && /^\s+\S/.test(line)) {
        lastLog = `${lastLog ?? ''} ${line.trim()}`;
      } else {
        inLogItem = false;
      }
    }
  }
  const unique = [...new Set(issues)];
  const depends = [...new Set(dependsOn)];
  const touched = [...new Set(touches)];
  return {
    ...(branch === undefined ? {} : { branch }),
    progress: {
      done,
      total,
      ...(lastLog === undefined ? {} : { lastLog }),
      ...(steps.length > 0 ? { steps } : {}),
    },
    ...(unique.length > 0 ? { issues: unique } : {}),
    ...(depends.length > 0 ? { dependsOn: depends } : {}),
    ...(touched.length > 0 ? { touches: touched } : {}),
  };
}

/**
 * The paths in a `touches:` value or list item (sprint 5.12): `[a, "b/"]`, `a, b` or `a`, each relative to the repo's
 * folder, as the plan format writes them (`src/main/batch/`, `docs/guide.md`). A leading `./` is dropped; an absolute
 * path, one with `..` or a `\`, and a glob are not paths Canopy matches, and are left out.
 */
function pathsIn(raw: string): string[] {
  const value = raw.replace(/\s+#.*$/, '').trim();
  const inner = value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value;
  return inner
    .split(',')
    .map((token) =>
      token
        .trim()
        .replace(/^["'`]|["'`]$/g, '')
        .replace(/^(\.\/)+/, ''),
    )
    .filter(
      (path) =>
        path !== '' &&
        !path.startsWith('/') &&
        !path.includes('\\') &&
        !/[*?[\]{}]/.test(path) &&
        !path.split('/').some((part) => part === '..' || part === '.'),
    );
}

/** The sprint ids in a front matter value: `[5.6, "2.14"]`, `5.6, 2.14` or `5.6` (sprint 5.7), at any depth (5.15). */
function sprintIdsIn(value: string): string[] {
  return value
    .replace(/[[\]"']/g, ' ')
    .split(/[\s,]+/)
    .filter(isSprintId);
}

/** The issue numbers in a front matter value: `[12, 15]`, `12, 15`, `#12` or `12`. */
function numbersIn(value: string): number[] {
  return [...value.matchAll(/\d{1,9}/g)].map((m) => Number(m[0])).filter((n) => n > 0);
}

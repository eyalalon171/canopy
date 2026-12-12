/**
 * Who owns a file (sprint 5.12, P1 and P2; sessions brief, decision 10): each open sprint branch's `touches`, as its
 * sprint file on that branch lists them, read as *Plans* reads the file (ADR 0018). A session that edits a file inside
 * another branch's `touches` is warned, never blocked; none is warned when its own sprint's `touches` covers the file
 * too, an overlap both sprints' starts compared (maintainer, 2026-12-11).
 */
import { posix } from 'node:path';

import type { PlanSprint, RepoPlan } from '../../shared/plan';

/**
 * A branch's own sprint row in its plan: the row as that branch has it, else the default branch's row that names it.
 * Undefined for a branch no sprint names, a task's, and when the plan isn't read.
 */
export function sprintRowOf(plan: RepoPlan | undefined, branch: string): PlanSprint | undefined {
  if (plan?.kind !== 'plan' || !branch.startsWith('sprint-')) return undefined;
  const rows = plan.sprints.filter((r) => r.row.branch === branch && r.change !== 'deleted');
  return (
    rows.find((r) => r.branches.includes(branch)) ?? rows.find((r) => r.branches.length === 0)
  )?.row;
}

/**
 * A path an edit names, relative to the session's folder, with `/` between its parts; undefined when it isn't inside
 * the folder. `folders` are the folder as the session knows it and as the disk resolves it (a `/tmp` that is
 * `/private/tmp`): an edit's path may be written either way.
 */
export function relativeIn(folders: readonly string[], path: string): string | undefined {
  if (!posix.isAbsolute(path)) return undefined;
  const target = posix.normalize(path);
  for (const folder of folders) {
    const root = posix.normalize(folder).replace(/\/+$/, '');
    if (root === '' || !target.startsWith(`${root}/`)) continue;
    const relative = target.slice(root.length + 1);
    if (relative !== '' && !relative.split('/').includes('..')) return relative;
  }
  return undefined;
}

/** Whether `touches` covers a file: it lists the file itself, or a folder (ending in `/`) the file is inside. */
export function covers(touches: readonly string[] | undefined, file: string): boolean {
  return (touches ?? []).some((entry) =>
    entry.endsWith('/') ? file.startsWith(entry) : file === entry,
  );
}

/** Another branch whose `touches` covers the file. */
export interface FileOwner {
  readonly branch: string;
  /** Its item, as the batch names it (`5.12`, `ops-1.2`), when its branch names one. */
  readonly item?: string;
  /** Its sessions' names, running ones first; empty when it has none Canopy knows. */
  readonly sessions: readonly string[];
  /** Whether any of its sessions runs: a message to a closed one waits until the user reopens it. */
  readonly running: boolean;
}

/**
 * The notice for the editing session (P2): which branches have the file, and that it may message them. Sprint 5.18
 * (P7): short enough for a notice's 200 characters with a long path.
 */
export function ownershipText(file: string, owners: readonly FileOwner[]): string {
  const each = owners.map((owner) => {
    const id = owner.item === undefined ? `\`${owner.branch}\`` : owner.item;
    const branch = owner.item === undefined ? '' : `branch \`${owner.branch}\`, `;
    const who =
      owner.sessions.length === 0
        ? 'no session'
        : `session ${owner.sessions.map((s) => `\`${s}\``).join(', ')}${owner.running ? '' : ', closed'}`;
    return `${id}'s \`touches\` (${branch}${who})`;
  });
  return (
    `\`${file}\` is in ${each.join(' and in ')}, not yours: message ${owners.length === 1 ? 'it' : 'them'} ` +
    `if your change affects ${owners.length === 1 ? 'its' : 'their'} work.`
  );
}

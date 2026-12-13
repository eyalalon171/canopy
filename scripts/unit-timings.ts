/**
 * `pnpm test:timings` (sprint 4.4, P7): the unit tests over their 1 s budget (`CLAUDE.md` → *Toolchain*), slowest
 * first, from Vitest's JSON report. Each one is made faster, or says in its sprint why it needs the time.
 *
 * Usage: node scripts/unit-timings.ts <vitest's JSON report>
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

export const UNIT_BUDGET_MS = 1_000;

interface Report {
  readonly testResults: readonly {
    readonly name: string;
    readonly assertionResults: readonly {
      readonly fullName: string;
      readonly duration?: number | null;
    }[];
  }[];
}

/** Each test over budget, `<time>  <file> > <name>`, slowest first. */
export function overBudget(report: Report, root: string): string[] {
  const slow: { ms: number; line: string }[] = [];
  for (const file of report.testResults) {
    for (const test of file.assertionResults) {
      const ms = test.duration ?? 0;
      if (ms > UNIT_BUDGET_MS)
        slow.push({ ms, line: `${relative(root, file.name)} > ${test.fullName}` });
    }
  }
  return slow
    .sort((a, b) => b.ms - a.ms)
    .map((s) => `${`${(s.ms / 1000).toFixed(1)}s`.padStart(6)}  ${s.line}`);
}

if (import.meta.main) {
  const path = process.argv[2];
  if (path === undefined) {
    console.error('usage: node scripts/unit-timings.ts <vitest JSON report>');
    process.exit(1);
  }
  const report = JSON.parse(readFileSync(path, 'utf8')) as Report;
  const lines = overBudget(report, process.cwd());
  const total = report.testResults.reduce((n, f) => n + f.assertionResults.length, 0);
  console.log(
    `${String(lines.length)} of ${String(total)} unit tests over the ${String(UNIT_BUDGET_MS / 1000)}s budget${lines.length === 0 ? '' : ':'}`,
  );
  for (const line of lines) console.log(line);
}

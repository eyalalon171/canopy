/**
 * The e2e suite's timing report (sprint 4.4, P7): each test's time, slowest first, against the budget in `CLAUDE.md`
 * (8 s a test), and how many times the specs launched Canopy (P9). Written to `test-results/e2e-timings.txt` when the
 * run ends, and its head printed, so a slow test shows in every run, the gate's included.
 */
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/** An e2e test's budget (`CLAUDE.md` → *Toolchain*): a test over it is made faster, or says in its sprint why not. */
export const E2E_BUDGET_MS = 8_000;

const ROOT = join(import.meta.dirname, '..');
const REPORT = join(ROOT, 'test-results', 'e2e-timings.txt');
/** One line per launch, `<spec file>`, appended by `launchCanopy` in every worker. */
export const LAUNCHES = join(ROOT, 'test-results', '.launches');

/** Records one launch of Canopy for the report (`e2e/app.ts`). */
export function recordLaunch(spec: string): void {
  try {
    mkdirSync(dirname(LAUNCHES), { recursive: true });
    appendFileSync(LAUNCHES, `${spec}\n`);
  } catch {
    // The report is information: a launch it missed fails nothing.
  }
}

interface Timed {
  readonly title: string;
  readonly ms: number;
  readonly status: string;
}

/** The report's text: the run's totals, then each test slowest first, a `!` on each over budget. */
export function formatTimings(
  tests: readonly Timed[],
  launches: ReadonlyMap<string, number>,
  wallMs: number,
  workers: number,
): string {
  const sorted = [...tests].sort((a, b) => b.ms - a.ms);
  const over = sorted.filter((t) => t.ms > E2E_BUDGET_MS);
  const total = [...launches.values()].reduce((a, b) => a + b, 0);
  const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;
  const lines = [
    `${String(tests.length)} tests in ${seconds(wallMs)} at ${String(workers)} worker(s); ${String(total)} launches of Canopy; ${String(over.length)} over the ${seconds(E2E_BUDGET_MS)} budget`,
    '',
    ...sorted.map(
      (t) =>
        `${t.ms > E2E_BUDGET_MS ? '!' : ' '} ${seconds(t.ms).padStart(7)}  ${t.title}${t.status === 'passed' ? '' : `  (${t.status})`}`,
    ),
    '',
    'Launches per spec file:',
    ...[...launches.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([spec, n]) => `  ${String(n).padStart(3)}  ${spec}`),
  ];
  return `${lines.join('\n')}\n`;
}

export default class TimingReporter implements Reporter {
  private readonly tests: Timed[] = [];
  private started = Date.now();
  private workers = 1;

  onBegin(config: { workers: number }): void {
    this.started = Date.now();
    this.workers = config.workers;
    rmSync(LAUNCHES, { force: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const file = relative(ROOT, test.location.file);
    // A retried test counts its last try; with `retries: 0` there is one.
    const title = `${file}:${String(test.location.line)} ${test.title}`;
    const at = this.tests.findIndex((t) => t.title === title);
    const timed = { title, ms: result.duration, status: result.status };
    if (at === -1) this.tests.push(timed);
    else this.tests[at] = timed;
  }

  onEnd(): void {
    const launches = new Map<string, number>();
    try {
      for (const spec of readFileSync(LAUNCHES, 'utf8').split('\n')) {
        if (spec !== '') launches.set(spec, (launches.get(spec) ?? 0) + 1);
      }
    } catch {
      // No launch recorded.
    }
    const text = formatTimings(this.tests, launches, Date.now() - this.started, this.workers);
    mkdirSync(dirname(REPORT), { recursive: true });
    writeFileSync(REPORT, text);
    const head = text.split('\n').slice(0, 12).join('\n');
    console.log(`\n${head}\n… the whole report: ${relative(ROOT, REPORT)}`);
  }
}

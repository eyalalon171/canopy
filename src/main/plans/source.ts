/**
 * Plan sources (sprint 5.1, P3; ADR 0018): where a repo's plan comes from, apart from the agent adapter (ADR 0004).
 * A source reads one version of a plan through a `FileReader`, which reads a file of the repo from one place: a
 * folder's working tree, or a commit. The source never touches the disk or git itself, so one source serves both.
 * Only Canopy's format is a source today; GitHub Issues and a plain Markdown file are deferred (plans brief).
 */
import { sprintBranch, type Plan, type PlanProblem, type PlanSprint } from '../../shared/plan';
import { parseRoadmap, parseSprintFile } from './canopy-format';

/** A file read from one place: its text, or why not. */
export type FileRead =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'missing' }
  | { readonly kind: 'refused'; readonly reason: string };

/** Reads a file by its path relative to the repo's folder. */
export type FileReader = (path: string) => Promise<FileRead>;

/** One version of a plan, and the files it was read from (so a live copy knows what to watch). */
export type PlanRead =
  | { readonly kind: 'plan'; readonly plan: Plan; readonly files: readonly string[] }
  | { readonly kind: 'missing'; readonly reason: string };

export interface PlanSource {
  /** Reads one version of the plan. */
  read(read: FileReader): Promise<PlanRead>;
}

/** At most this many sprint files are read per version, so a runaway roadmap can't make Canopy read thousands. */
export const SPRINT_FILE_CAP = 500;

/** Canopy's format (`docs/plan-format.md`): a roadmap at `path`, and the sprint files it links. */
export class CanopyFormatSource implements PlanSource {
  readonly #path: string;
  readonly #key: string | undefined;

  /** `key`: a repo's plan beyond its first (sprint 5.13), whose sprints' branches carry it (`sprint-ops-1.2-…`). */
  constructor(path: string, key?: string) {
    this.#path = path;
    this.#key = key;
  }

  async read(read: FileReader): Promise<PlanRead> {
    const roadmap = await read(this.#path);
    if (roadmap.kind === 'missing') return { kind: 'missing', reason: `${this.#path} isn’t there` };
    if (roadmap.kind === 'refused')
      return { kind: 'missing', reason: `${this.#path}: ${roadmap.reason}` };
    const parsed = parseRoadmap(roadmap.text, this.#path);
    const key = this.#key;
    const plan =
      key === undefined
        ? parsed
        : {
            ...parsed,
            sprints: parsed.sprints.map((s) => ({ ...s, branch: sprintBranch(s.id, s.slug, key) })),
          };
    const problems: PlanProblem[] = [...plan.problems];
    const files = [this.#path];
    const linked = plan.sprints.filter((s) => s.file !== undefined).slice(0, SPRINT_FILE_CAP);
    // Read together: at a commit each is a git command, and one at a time adds up across branches.
    const reads = new Map(
      await Promise.all(linked.map(async (s) => [s.id, await read(s.file ?? '')] as const)),
    );
    const sprints: PlanSprint[] = [];
    for (const sprint of plan.sprints) {
      const file = reads.get(sprint.id);
      if (sprint.file === undefined || file === undefined) {
        sprints.push(sprint);
        continue;
      }
      files.push(sprint.file);
      if (file.kind !== 'text') {
        problems.push({
          file: this.#path,
          line: sprint.line,
          message: `couldn't read sprint ${sprint.id}'s file ${sprint.file}: ${
            file.kind === 'missing' ? 'it isn’t there' : file.reason
          }`,
        });
        sprints.push(sprint);
        continue;
      }
      const parsed = parseSprintFile(file.text);
      sprints.push({
        ...sprint,
        branch: parsed.branch ?? sprint.branch,
        progress: parsed.progress,
        ...(parsed.issues === undefined ? {} : { issues: parsed.issues }),
        ...(parsed.dependsOn === undefined ? {} : { dependsOn: parsed.dependsOn }), // 5.7
        ...(parsed.touches === undefined ? {} : { touches: parsed.touches }), // 5.12
      });
    }
    return { kind: 'plan', plan: { ...plan, sprints, problems }, files };
  }
}

/**
 * Starting a plan for a repo with none (sprint 5.9): what a repo without a plan has at the default path, and the
 * prompt typed into the session *Start a plan* opens, never sent. Apart from the plan service's reads: this looks at
 * one fixed path in the repo's own folder, and only says what kind of file is there.
 */
import type { NoPlanState } from '../../shared/api';
import { DEFAULT_PLAN_PATH, type PlanSource } from '../../shared/plan';
import type { RepoStore } from '../repo-store';
import { looksLikeCanopyFormat } from './canopy-format';
import { planPathProblem } from './plan-source';
import { folderReader } from './read';

/** The workflow plugin's skill (`plugin/skills/plan-init/`), always with its prefix: a bare name loses to a repo's own. */
export const PLAN_INIT_COMMAND = '/canopy:plan-init';

/**
 * What a listed repo's plan path holds in its own folder (P4, P5): the source's path when it's on, else the default.
 * A roadmap in the format, which Canopy offers to turn on (or reads, with the source on); another file there, which
 * the skill would refuse to overwrite; or nothing, where *Start a plan* shows. Undefined for a repo that isn't listed
 * or whose folder is gone. Only that file's headings are looked at, as 5.1's offer does.
 */
export async function noPlanState(
  store: RepoStore | undefined,
  repoPath: string,
): Promise<NoPlanState | undefined> {
  const repo = await store?.get(repoPath);
  if (repo === undefined || repo.missing === true) return undefined;
  const path = repo.plan.kind === 'canopy' ? repo.plan.path : DEFAULT_PLAN_PATH;
  const read = await folderReader(repo.path)(path);
  if (read.kind === 'missing') return 'none';
  return read.kind === 'text' && looksLikeCanopyFormat(read.text) ? 'format' : 'other';
}

/**
 * The prompt *Start a plan* types: the skill, with the source's path when it's on at a path other than the default
 * (a source whose file is missing). A path main can't vouch for is left out, and the skill takes its default.
 */
export function planInitPrompt(source: PlanSource): string {
  if (
    source.kind !== 'canopy' ||
    source.path === DEFAULT_PLAN_PATH ||
    planPathProblem(source.path) !== undefined ||
    /\s/.test(source.path)
  )
    return PLAN_INIT_COMMAND;
  return `${PLAN_INIT_COMMAND} ${source.path}`;
}

/**
 * The prompt for a session *Start a plan* asked for, or undefined when nothing is typed: the repo isn't listed, the
 * session isn't in the repo's own folder, or its *Workflow plugin* is off (the window offers to turn it on first, P4).
 */
export async function planInitPromptFor(
  store: RepoStore | undefined,
  repoPath: string,
  folder: string,
): Promise<string | undefined> {
  const repo = await store?.get(repoPath);
  if (repo === undefined || repo.missing === true || folder !== repo.path) return undefined;
  if (repo.workflow !== true) return undefined;
  return planInitPrompt(repo.plan);
}

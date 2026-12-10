/**
 * The window's plan calls (sprint 5.1, P8; ADR 0018), each checked in main: the window names a repo, never a folder,
 * branch or path, and gets back parsed plans, never a file. Kept apart from `index.ts` so its calls sit in one place.
 */
import type { IpcMainInvokeEvent } from 'electron';

import { CHANNELS } from '../../shared/api';
import type { PlanSource } from '../../shared/plan';
import type { RepoStore } from '../repo-store';
import { noPlanState } from './init';
import { findPlanFiles } from './find';
import { checkMorePlans, planFolderProblem, planPathProblem } from './plan-source';
import { PlansService, type PlanRepo } from './service';

export interface PlansIpcHost {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent) => boolean;
  readonly repos: () => RepoStore | undefined;
  readonly send: (channel: string, ...args: unknown[]) => void;
}

/** The folders Canopy knows for each listed repo: its own and the worktrees the user added. */
async function planRepos(store: RepoStore | undefined): Promise<PlanRepo[]> {
  if (store === undefined) return [];
  return (await store.list())
    .filter((repo) => repo.missing !== true)
    .map((repo) => ({
      path: repo.path,
      plan: repo.plan,
      ...(repo.morePlans === undefined ? {} : { morePlans: repo.morePlans }), // sprint 5.13
      folders: [repo.path, ...(store.marks(repo.path)?.added ?? [])],
    }));
}

/** A source the window sent, checked: why it's refused, or the source. */
export function checkPlanSource(value: unknown): { source: PlanSource } | { refused: string } {
  if (typeof value !== 'object' || value === null) return { refused: 'Bad request.' };
  const v = value as Record<string, unknown>;
  if (v['kind'] === 'none') return { source: { kind: 'none' } };
  if (v['kind'] !== 'canopy' || typeof v['path'] !== 'string') return { refused: 'Bad request.' };
  const problem = planPathProblem(v['path']);
  return problem === undefined
    ? { source: { kind: 'canopy', path: v['path'] } }
    : { refused: problem };
}

/**
 * Whether a repo whose source is off keeps a plan in the format at the default path: only that file's headings are
 * looked at (P4), in the repo's own folder.
 */
export async function suggestsPlan(
  store: RepoStore | undefined,
  repoPath: string,
): Promise<boolean> {
  const repo = await store?.get(repoPath);
  if (repo?.plan.kind !== 'none') return false;
  return (await noPlanState(store, repoPath)) === 'format';
}

/** Registers the plan calls and returns the service, to start and to tell about focus. */
export function registerPlans(host: PlansIpcHost): PlansService {
  const service = new PlansService({
    repos: () => planRepos(host.repos()),
    send: (plans) => {
      host.send(CHANNELS.plansChanged, plans);
    },
  });
  host.handle(CHANNELS.plans, async (event) => {
    if (!host.fromOurWindow(event)) return [];
    return service.plans();
  });
  host.handle(CHANNELS.setPlanSource, async (event, repoPath, value) => {
    const store = host.repos();
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string' || store === undefined)
      return 'Bad request.';
    const checked = checkPlanSource(value);
    if ('refused' in checked) return checked.refused;
    // Sprint 5.13: the first plan's path can't be one of the others'.
    const path = checked.source.kind === 'canopy' ? checked.source.path : undefined;
    const others = (await store.get(repoPath))?.morePlans ?? [];
    if (others.some((p) => p.path === path)) return `${path ?? ''} is already a plan of this repo.`;
    if (!(await store.setPlan(repoPath, checked.source))) return 'That repo isn’t in the list.';
    await service.refresh();
    return undefined;
  });
  host.handle(CHANNELS.suggestPlan, async (event, repoPath) => {
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string') return false;
    return suggestsPlan(host.repos(), repoPath);
  });
  // Several plans (sprint 5.13, P2)
  host.handle(CHANNELS.setMorePlans, async (event, repoPath, value) => {
    const store = host.repos();
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string' || store === undefined)
      return 'Bad request.';
    const repo = await store.get(repoPath);
    if (repo === undefined) return 'That repo isn’t in the list.';
    if (repo.plan.kind !== 'canopy') return 'Turn the plan source on first.';
    const checked = checkMorePlans(repo.plan.path, value);
    if ('refused' in checked) return checked.refused;
    if (!(await store.setMorePlans(repoPath, checked.plans))) return 'That repo isn’t in the list.';
    await service.refresh();
    return undefined;
  });
  host.handle(CHANNELS.setPlanSearch, async (event, repoPath, folder) => {
    const store = host.repos();
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string' || store === undefined)
      return 'Bad request.';
    if (folder !== undefined && typeof folder !== 'string') return 'Bad request.';
    const trimmed = folder?.trim().replace(/\/+$/, '');
    const problem = trimmed === undefined ? undefined : planFolderProblem(trimmed);
    if (problem !== undefined) return problem;
    if (!(await store.setPlanSearch(repoPath, trimmed))) return 'That repo isn’t in the list.';
    return undefined;
  });
  host.handle(CHANNELS.planFiles, async (event, repoPath) => {
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string') return [];
    const repo = await host.repos()?.get(repoPath);
    if (repo === undefined || repo.missing === true) return [];
    return findPlanFiles(repo.path, repo.planSearch);
  });
  return service;
}

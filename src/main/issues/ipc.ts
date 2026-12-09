/**
 * The window's issue calls (sprint 5.8), each checked in main: the window names a repo and an issue's number, never a
 * command, host or URL. Kept apart from `index.ts`, as the plan calls are.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import { CHANNELS } from '../../shared/api';
import type { RepoStore } from '../repo-store';
import { browserUrl } from '../terminal-links';
import type { IssueDeps } from './cli';
import { originRemote, suggestedHost, type IssueRemote } from './remote';
import { IssuesService } from './service';

export interface IssuesIpcHost {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly on: (
    channel: string,
    listener: (event: IpcMainEvent, ...args: unknown[]) => void,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  readonly repos: () => RepoStore | undefined;
  readonly send: (channel: string, ...args: unknown[]) => void;
  /** The issue numbers a repo's plan names (P6). */
  readonly named: (repoPath: string) => Promise<readonly number[]>;
  /** Opens an `http` or `https` URL in the browser. */
  readonly openExternal: (url: string) => Promise<void>;
  readonly deps: IssueDeps;
  readonly origin?: (folder: string) => Promise<IssueRemote | undefined>;
}

/**
 * `origin`'s host when *Plans* should offer *Issues* for the repo: listed, there, *Issues* off, and on GitHub or
 * gitlab.com. Reads only the remote, locally.
 */
export async function suggestsIssues(
  store: RepoStore | undefined,
  repoPath: string,
  origin: (folder: string) => Promise<IssueRemote | undefined> = originRemote,
): Promise<string | undefined> {
  const repo = await store?.get(repoPath);
  if (repo === undefined || repo.missing === true || repo.issues === true) return undefined;
  const remote = await origin(repo.path);
  return remote !== undefined && suggestedHost(remote.host) ? remote.host : undefined;
}

/** Registers the issue calls and returns the service, to tell about focus and to stop. */
export function registerIssues(host: IssuesIpcHost): IssuesService {
  const service = new IssuesService(
    {
      repos: async () => {
        const store = host.repos();
        if (store === undefined) return [];
        return (await store.list())
          .filter((r) => r.missing !== true)
          .map((r) => ({ path: r.path, issues: r.issues === true }));
      },
      named: host.named,
      send: (list) => {
        host.send(CHANNELS.issuesChanged, list);
      },
    },
    { deps: host.deps, ...(host.origin === undefined ? {} : { origin: host.origin }) },
  );
  host.handle(CHANNELS.issues, (event) => (host.fromOurWindow(event) ? service.list() : []));
  host.handle(CHANNELS.refreshIssues, async (event, repoPath) => {
    if (!host.fromOurWindow(event)) return;
    if (repoPath !== undefined && typeof repoPath !== 'string') return;
    await service.refresh(repoPath);
  });
  host.on(CHANNELS.setIssuesShown, (event, shown) => {
    if (host.fromOurWindow(event) && typeof shown === 'boolean') service.shown(shown);
  });
  host.handle(CHANNELS.setIssues, async (event, repoPath, on) => {
    const store = host.repos();
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string' || typeof on !== 'boolean')
      return false;
    if (store === undefined || !(await store.setIssues(repoPath, on))) return false;
    await service.refresh(on ? repoPath : undefined);
    return true;
  });
  host.handle(CHANNELS.suggestIssues, async (event, repoPath) => {
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string') return undefined;
    return suggestsIssues(host.repos(), repoPath, host.origin);
  });
  host.handle(CHANNELS.openIssue, async (event, repoPath, number) => {
    if (!host.fromOurWindow(event) || typeof repoPath !== 'string' || typeof number !== 'number')
      return false;
    const url = browserUrl(service.issueUrl(repoPath, number));
    if (url === undefined) return false;
    try {
      await host.openExternal(url);
      return true;
    } catch {
      return false;
    }
  });
  return service;
}

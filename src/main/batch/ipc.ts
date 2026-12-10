/**
 * The batch in main (sprint 5.7, ADR 0023): what's kept loaded from `batch.json`, the service that checks each repo's
 * batch every 10 s, and the window's calls. The window names a repo and a branch; main acts only on a branch that's in
 * that repo's batch.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import { BATCH_CHANNELS } from '../../shared/api';
import type { RepoBatch } from '../../shared/batch';
import type { RepoPlan } from '../../shared/plan';
import { BatchService, type BatchMember } from './service';
import { BatchStore, type KeptBranch } from './store';

export interface BatchDeps {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  readonly send: (channel: string, ...args: unknown[]) => void;
  /** `batch.json`, in Canopy's data folder. */
  readonly file: string;
  readonly members: () => readonly BatchMember[];
  readonly plan: (repoPath: string, key?: string) => RepoPlan | undefined;
  readonly git: (folder: string, args: readonly string[]) => Promise<string | undefined>;
  /** Sends a notice from Canopy to a session (P4), through the message log. */
  readonly notify: (sessionId: string, text: string) => Promise<void>;
}

export interface Batch {
  readonly service: BatchService;
  /** Why the batch won't be kept on disk, for the user. */
  readonly warning: string | undefined;
  flush(): Promise<void>;
}

/** Loads what's kept, then answers the window. Call it before the window opens; `service.start()` begins the checks. */
export async function registerBatch(deps: BatchDeps): Promise<Batch> {
  const store = new BatchStore(deps.file);
  const kept = await store.load().catch((error: unknown) => {
    console.error('Canopy: could not load batch.json:', error);
    return [] as KeptBranch[];
  });
  const service = new BatchService(
    {
      members: deps.members,
      plan: deps.plan,
      git: deps.git,
      now: Date.now,
      save: (branches) =>
        store.save(branches).catch((error: unknown) => {
          console.error('Canopy: could not save batch.json:', error);
        }),
      changed: (batch: RepoBatch) => {
        deps.send(BATCH_CHANNELS.changed, batch);
      },
      notify: deps.notify,
    },
    kept,
  );

  deps.handle(BATCH_CHANNELS.list, (event): RepoBatch[] =>
    deps.fromOurWindow(event) ? service.all() : [],
  );
  deps.handle(
    BATCH_CHANNELS.mark,
    async (event, repoPath: unknown, branch: unknown, what: unknown, on: unknown) => {
      if (
        !deps.fromOurWindow(event) ||
        typeof repoPath !== 'string' ||
        typeof branch !== 'string' ||
        (what !== 'hold' && what !== 'ahead') ||
        typeof on !== 'boolean'
      ) {
        return false;
      }
      if (service.batchOf(repoPath)?.branches.some((b) => b.branch === branch) !== true)
        return false;
      await service.mark(repoPath, branch, what, on);
      return true;
    },
  );

  return { service, warning: store.warning, flush: () => store.flush() };
}

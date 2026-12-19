/**
 * The batch in main (sprint 5.7, ADR 0023): what's kept loaded from `batch.json`, the service that checks each repo's
 * batch every 10 s, and the window's calls. The window names a repo and a branch; main acts only on a branch that's in
 * that repo's batch.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

import { BATCH_CHANNELS } from '../../shared/api';
import type { RepoBatch } from '../../shared/batch';
import type { RepoPlan } from '../../shared/plan';
import { BatchService, type BatchMember, type BatchWorld } from './service';
import { BatchStore, type KeptBranch, type KeptTrain } from './store';
import type { GitRun } from './train';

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
  /** A line from Canopy to the user on a repo's log (sprint 5.12, P3). */
  readonly note: (repoPath: string, text: string) => void;
  /** Sprint 5.19 (P4): a repo's lead changed, for *Activity*: its line, as `leadLine` words it (T5-103, T5-105). */
  readonly leadChanged?: (repoPath: string, sessionId: string, text: string) => void;
  /** Git with its exit code (`gitExit`), which building a train needs (sprint 5.18, P2). */
  readonly run: GitRun;
  /** Sprint 7.4 (P7): one car of a full-auto train merged through the user's own CLI. */
  readonly mergeCar?: BatchWorld['mergeCar'];
  /** T5-163: whether the repo's *Issues* is on, which that merge needs, for the full-auto lead's *passed* notice. */
  readonly issuesOn?: BatchWorld['issuesOn'];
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
  const kept = await store.loadAll().catch((error: unknown) => {
    console.error('Canopy: could not load batch.json:', error);
    return { branches: [] as KeptBranch[], trains: [] as KeptTrain[] };
  });
  const service = new BatchService(
    {
      members: deps.members,
      plan: deps.plan,
      git: deps.git,
      now: Date.now,
      save: (branches, trains) =>
        store.save(branches, trains).catch((error: unknown) => {
          console.error('Canopy: could not save batch.json:', error);
        }),
      changed: (batch: RepoBatch) => {
        deps.send(BATCH_CHANNELS.changed, batch);
      },
      notify: deps.notify,
      note: deps.note,
      ...(deps.leadChanged === undefined ? {} : { leadChanged: deps.leadChanged }), // 5.19
      run: deps.run, // 5.18, P2
      ...(deps.mergeCar === undefined ? {} : { mergeCar: deps.mergeCar }), // 7.4, P7
      ...(deps.issuesOn === undefined ? {} : { issuesOn: deps.issuesOn }), // T5-163
    },
    kept.branches,
    kept.trains,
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

  // Sprint 5.12, P3: a session card's *Canopy's notices go here*, or the repo's *Clear* (`null`). Main acts only on a
  // running session of that repo, in a repo with a batch.
  deps.handle(BATCH_CHANNELS.coordinator, async (event, repoPath: unknown, sessionId: unknown) => {
    if (
      !deps.fromOurWindow(event) ||
      typeof repoPath !== 'string' ||
      (sessionId !== null && typeof sessionId !== 'string')
    ) {
      return false;
    }
    return service.setCoordinator(repoPath, sessionId ?? undefined);
  });

  return { service, warning: store.warning, flush: () => store.flush() };
}

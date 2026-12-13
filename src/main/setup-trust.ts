/**
 * The setup script's trust beyond one *Setup* tab (sprint 5.26; ADR 0015, amended 2026-12-13).
 *
 * - **One trust answers every ask for its text** (P1, T5-84): the *Setup* tabs waiting on the user are kept here, each
 *   with the text it showed. *Trust this version*, in a tab or in the repo's settings, takes every other ask of that
 *   repo and script that showed the same text, and main runs each as a check after the trust would. *Run once* and
 *   *Skip* answer only their own.
 * - **The repo's settings page** (P2, P3, T5-79) reads the script's state when it opens, and can trust the text it
 *   showed: refused unless the repo is listed, the script is its setup script, and the file still holds that text.
 *   It runs nothing there.
 */
import type { IpcMainInvokeEvent } from 'electron';

import { SETUP_TRUST_CHANNELS, type SetupState, type SetupTrustResult } from '../shared/api';
import type { RepoStore } from './repo-store';
import { checkSetup, isSetupText } from './setup-script';

/** A *Setup* tab's ask (T5-63): its repo's script, and the text it showed, absent when it couldn't be shown. */
export interface SetupAsk {
  readonly repoPath: string;
  readonly script: string;
  readonly shown?: string;
}

/** The *Setup* tabs that wait on the user's answer, by session (T5-63; sprint 5.26, P1). */
export class SetupAsks {
  readonly #asks = new Map<string, SetupAsk>();

  set(sessionId: string, ask: SetupAsk): void {
    this.#asks.set(sessionId, ask);
  }

  get(sessionId: string): SetupAsk | undefined {
    return this.#asks.get(sessionId);
  }

  /** An answer of its own, or its session's end: the ask goes. */
  delete(sessionId: string): boolean {
    return this.#asks.delete(sessionId);
  }

  /**
   * P1: takes every ask of `repoPath`'s `script` that showed `text`, which a trust of that text answers, and gives
   * their sessions. One that showed another text, or couldn't show any, keeps waiting.
   */
  takeShown(repoPath: string, script: string, text: string): string[] {
    const taken: string[] = [];
    for (const [sessionId, ask] of this.#asks) {
      if (ask.repoPath === repoPath && ask.script === script && ask.shown === text)
        taken.push(sessionId);
    }
    for (const sessionId of taken) this.#asks.delete(sessionId);
    return taken;
  }
}

/** What the state and the trust read of a repo. */
export type SetupTrustStore = Pick<RepoStore, 'get' | 'setupTrusted' | 'trustSetup'>;

/**
 * P2: the repo's setup script as its settings page shows it, checked as before a run: off, the trusted version,
 * changed (all of it new when Canopy kept no copy), or a file that can't be run or shown. A repo that isn't listed
 * reads as off; its script's path is always the repo's own.
 */
export async function readSetupState(
  store: SetupTrustStore,
  repoPath: string,
): Promise<SetupState> {
  const repo = await store.get(repoPath);
  if (repo?.setupScript === undefined) return { kind: 'off' };
  const script = repo.setupScript;
  if (repo.missing === true)
    return { kind: 'unreadable', script, reason: 'The repo’s folder is gone.' };
  const check = await checkSetup(repo.path, script, store.setupTrusted(repo.path, script));
  if (check.kind === 'run') return { kind: 'trusted', script };
  if (check.kind === 'refused') return { kind: 'unreadable', script, reason: check.reason };
  const { current, unshowable } = check.change;
  if (current === undefined)
    return {
      kind: 'unreadable',
      script,
      reason: `Its change can’t be shown: ${unshowable ?? 'it can’t be read'}.`,
    };
  return { kind: 'changed', change: { ...check.change, current } };
}

/** A settings page's trust: kept, for the repo at its listed path; or why not, as `SetupTrustResult` says. */
export type ShownTrust =
  | { readonly kind: 'trusted'; readonly repoPath: string }
  | Exclude<SetupTrustResult, { kind: 'trusted' }>;

/**
 * P3: trusts `text` as the repo's setup script `script`, as the settings page showed it, and runs nothing. Refused
 * unless the repo is listed, `script` is its setup script, and the file, checked as before a run, still holds `text`;
 * a file that changed since gives its state now. The caller then answers the asks waiting on `text` (P1).
 */
export async function trustShownSetup(
  store: SetupTrustStore,
  repoPath: string,
  script: string,
  text: string,
): Promise<ShownTrust> {
  const repo = await store.get(repoPath);
  if (repo === undefined) return { kind: 'refused', reason: 'That repo isn’t in the list.' };
  if (repo.setupScript !== script)
    return { kind: 'refused', reason: 'That isn’t the repo’s setup script.' };
  if (repo.missing === true) return { kind: 'refused', reason: 'The repo’s folder is gone.' };
  const check = await checkSetup(repo.path, script, text);
  if (check.kind === 'refused') return { kind: 'refused', reason: check.reason };
  if (check.kind === 'changed')
    return { kind: 'changed', state: await readSetupState(store, repoPath) };
  return (await store.trustSetup(repo.path, script, text))
    ? { kind: 'trusted', repoPath: repo.path }
    : { kind: 'refused', reason: 'That isn’t the repo’s setup script.' };
}

export interface SetupTrustHost {
  readonly handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => void;
  readonly fromOurWindow: (event: IpcMainInvokeEvent) => boolean;
  readonly repos: () => SetupTrustStore | undefined;
  /** P1: answers each ask waiting on `text` of the repo's `script`, and gives how many it answered. */
  readonly answerTrusted: (repoPath: string, script: string, text: string) => number;
}

/** Registers the window's two calls (P4), each checked in main. */
export function registerSetupTrust(host: SetupTrustHost): void {
  host.handle(SETUP_TRUST_CHANNELS.state, async (event, repoPath): Promise<SetupState> => {
    const store = host.repos();
    if (!host.fromOurWindow(event) || store === undefined || typeof repoPath !== 'string')
      return { kind: 'off' };
    return readSetupState(store, repoPath);
  });
  host.handle(
    SETUP_TRUST_CHANNELS.trust,
    async (event, repoPath, script, text): Promise<SetupTrustResult> => {
      const store = host.repos();
      if (
        !host.fromOurWindow(event) ||
        store === undefined ||
        typeof repoPath !== 'string' ||
        typeof script !== 'string' ||
        !isSetupText(text)
      )
        return { kind: 'refused', reason: 'Bad request.' };
      const trusted = await trustShownSetup(store, repoPath, script, text);
      if (trusted.kind !== 'trusted') return trusted;
      return { kind: 'trusted', answered: host.answerTrusted(trusted.repoPath, script, text) };
    },
  );
}

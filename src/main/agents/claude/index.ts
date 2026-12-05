/**
 * The Claude Code adapter (ADR 0004): launches `claude` with Canopy's hooks (ADR 0003, ADR 0006) and turns hooks,
 * the session registry and the process exit into a session's state with the rule in `state.ts`.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { AgentAdapter, AgentContext, SessionEvents, SessionWatcher } from '../adapter';
import { buildHookSettings, claudeArgs, claudeEnv } from './hooks';
import { findLiveSession, readRegistryStatus, registryDir } from './registry';
import { asHookPayload, isUserPrompt, nextState, type AgentState, type Signal } from './state';

/** How often the registry is read while it can end a state (working, background, needs you). E1 polled at 200 ms. */
const REGISTRY_POLL_MS = 250;

export interface ClaudeAdapterOptions {
  /** Where the registry lives; defaults to Claude Code's own (`registryDir`). Tests point it elsewhere. */
  readonly registryDir?: string;
  readonly pollMs?: number;
}

class ClaudeWatcher implements SessionWatcher {
  private state: AgentState = 'idle';
  private timer: NodeJS.Timeout | undefined;
  /** The last registry status read since polling started; undefined until the first read. */
  private lastStatus: string | undefined;
  private reading = false;

  constructor(
    private readonly sessionId: string,
    private readonly pid: number,
    private readonly events: SessionEvents,
    private readonly dir: string,
    private readonly pollMs: number,
  ) {}

  hook(payload: Readonly<Record<string, unknown>>): void {
    const hook = asHookPayload(payload);
    if (hook === undefined || hook.session_id !== this.sessionId) return;
    if (
      hook.hook_event_name === 'UserPromptSubmit' &&
      typeof hook.prompt === 'string' &&
      isUserPrompt(hook.prompt)
    ) {
      this.events.prompt(hook.prompt);
    }
    this.apply({ source: 'hook', payload: hook });
  }

  exit(): void {
    this.apply({ source: 'exit' });
  }

  dispose(): void {
    this.stopPolling();
  }

  private apply(signal: Signal): void {
    const next = nextState(this.state, signal);
    if (next === this.state) return;
    this.state = next;
    // The registry only matters while it can end the state (ADR 0003): poll then, and only then. The baseline is
    // kept across working ↔ background ↔ needs you, so the change that ends one isn't mistaken for a baseline.
    if (next === 'working' || next === 'background' || next === 'needs_you') this.startPolling();
    else this.stopPolling();
    this.events.state(next);
  }

  private startPolling(): void {
    if (this.timer !== undefined) return;
    this.lastStatus = undefined;
    this.timer = setInterval(() => {
      void this.poll();
    }, this.pollMs);
    void this.poll();
  }

  private stopPolling(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    this.lastStatus = undefined;
  }

  private async poll(): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    try {
      const status = await readRegistryStatus(this.dir, this.pid, this.sessionId);
      if (this.timer === undefined || status === undefined) return;
      const previous = this.lastStatus;
      this.lastStatus = status;
      // The first read is a baseline: the registry trails the hooks by 0.1–0.3 s, so a stale `idle` read just after a
      // prompt must not end the turn. Only a change counts.
      if (previous !== undefined && status !== previous) this.apply({ source: 'registry', status });
    } finally {
      this.reading = false;
    }
  }
}

export function createClaudeAdapter(options: ClaudeAdapterOptions = {}): AgentAdapter {
  let settingsPath: string | undefined;
  let socketPath: string | undefined;
  const dir = options.registryDir ?? registryDir(process.env);
  const pollMs = options.pollMs ?? REGISTRY_POLL_MS;

  return {
    id: 'claude',
    name: 'Claude Code',
    command: 'claude',

    async prepare(context: AgentContext): Promise<void> {
      settingsPath = join(context.runDir, 'claude-hooks.json');
      socketPath = context.socketPath;
      await writeFile(settingsPath, JSON.stringify(buildHookSettings(), null, 2), { mode: 0o600 });
    },

    launch(sessionId, baseEnv, options = {}) {
      if (settingsPath === undefined || socketPath === undefined) {
        throw new Error('the Claude adapter was not prepared');
      }
      return {
        args: claudeArgs(settingsPath, sessionId, options.resume === true),
        env: claudeEnv(baseEnv, socketPath),
      };
    },

    async openElsewhere(sessionId) {
      return (await findLiveSession(dir, sessionId)) !== undefined;
    },

    sessionOf(payload) {
      return asHookPayload(payload)?.session_id;
    },

    watch(sessionId, pid, events) {
      return new ClaudeWatcher(sessionId, pid, events, dir, pollMs);
    },
  };
}

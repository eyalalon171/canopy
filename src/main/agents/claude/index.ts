/**
 * The Claude Code adapter (ADR 0004): launches `claude` with Canopy's hooks (ADR 0003, ADR 0006) and turns hooks,
 * the session registry and the process exit into a session's state with the rule in `state.ts`.
 */
import { rmSync, writeFileSync } from 'node:fs';
import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { AgentAdapter, AgentContext, SessionEvents, SessionWatcher } from '../adapter';
import { buildHookSettings, claudeArgs, claudeEnv } from './hooks';
import { findLiveSession, readRegistryStatus, registryDir } from './registry';
import { asHookPayload, isUserPrompt, nextState, type AgentState, type Signal } from './state';
import {
  settingsFiles,
  STATUSLINE_SCRIPT,
  statusLineSetting,
  statusOf,
  usageFrom,
  userStatusLine,
} from './statusline';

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
    /** The session's own settings file, removed once it ends. */
    private readonly settingsPath: string | undefined,
  ) {}

  hook(payload: Readonly<Record<string, unknown>>): void {
    // The status line's report (ADR 0011): usage, never a change of state.
    const status = statusOf(payload);
    if (status !== undefined) {
      if (status.sessionId !== this.sessionId) return;
      const { usage, limits } = usageFrom(status.status);
      this.events.usage(usage, limits);
      return;
    }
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
    if (this.settingsPath !== undefined) rmSync(this.settingsPath, { force: true });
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
  let runDir: string | undefined;
  let scriptPath: string | undefined;
  let socketPath: string | undefined;
  /** Each session's own settings file (sprint 2.1): its status line carries the user's padding and refresh. */
  const settingsOf = (sessionId: string) => join(runDir ?? '', `claude-${sessionId}.json`);
  const dir = options.registryDir ?? registryDir(process.env);
  const pollMs = options.pollMs ?? REGISTRY_POLL_MS;

  return {
    id: 'claude',
    name: 'Claude Code',
    command: 'claude',

    async prepare(context: AgentContext): Promise<void> {
      runDir = context.runDir;
      socketPath = context.socketPath;
      scriptPath = join(context.runDir, 'canopy-statusline.sh');
      await writeFile(scriptPath, STATUSLINE_SCRIPT, { mode: 0o700 });
      await chmod(scriptPath, 0o700);
    },

    launch(sessionId, baseEnv, launchOptions = {}) {
      if (runDir === undefined || scriptPath === undefined || socketPath === undefined) {
        throw new Error('the Claude adapter was not prepared');
      }
      // The user's own status line, read-only, for the folder the session runs in (ADR 0011).
      const user =
        launchOptions.cwd === undefined
          ? undefined
          : userStatusLine(settingsFiles(launchOptions.cwd, baseEnv));
      const settingsPath = settingsOf(sessionId);
      writeFileSync(
        settingsPath,
        JSON.stringify(buildHookSettings(statusLineSetting(scriptPath, user)), null, 2),
        { mode: 0o600 },
      );
      return {
        args: claudeArgs(settingsPath, sessionId, launchOptions.resume === true),
        env: claudeEnv(baseEnv, socketPath, user?.command),
      };
    },

    async openElsewhere(sessionId) {
      return (await findLiveSession(dir, sessionId)) !== undefined;
    },

    sessionOf(payload) {
      return statusOf(payload)?.sessionId ?? asHookPayload(payload)?.session_id;
    },

    watch(sessionId, pid, events) {
      return new ClaudeWatcher(
        sessionId,
        pid,
        events,
        dir,
        pollMs,
        runDir === undefined ? undefined : settingsOf(sessionId),
      );
    },
  };
}

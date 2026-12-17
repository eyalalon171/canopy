/**
 * The Claude Code adapter (ADR 0004): launches `claude` with Canopy's hooks (ADR 0003, ADR 0006) and turns hooks,
 * the session registry and the process exit into a session's state with the rule in `state.ts`.
 */
import { rmSync, writeFileSync } from 'node:fs';
import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { AgentAdapter, AgentContext, SessionEvents, SessionWatcher } from '../adapter';
import {
  ASK_LINE,
  checkClaudeArgs,
  checkClaudePermissionMode,
  checkClaudePrompt,
  withAppendedLine,
} from './args';
import { publishedArtifact } from './artifacts';
import { conversationStart } from './conversation';
import { claudeFirstRun } from './first-run';
import { editedPath } from './edits';
import { flyEvent } from './fly'; // sprint 7.1
import { postToInbox } from './inbox';
import { RunningTools } from './running'; // T7-21
import { showsTrustPrompt, TRUST_TAIL } from './trust';
import { TurnTracker } from './turns';
import { sendPrompt, typePrompt } from './typing';
import { answerRequest, requestKey } from './answers'; // sprint 7.2
import {
  apiMcpConfig,
  buildHookSettings,
  claudeArgs,
  claudeEnv,
  ENVELOPE_ANSWER_KEY,
  ENVELOPE_INBOX_KEY,
  ENVELOPE_SECRET_KEY,
  ENVELOPE_SESSION_KEY,
} from './hooks';
import { findLiveSession, readRegistryStatus, registryDir } from './registry';
import {
  advance,
  asHookPayload,
  HELD_IDLE_MS,
  heldIdleEndsTurn,
  INITIAL_RULE_STATE,
  isUserPrompt,
  type RuleState,
  type Signal,
} from './state';
import {
  sessionCompactOverride,
  settingsFiles,
  STATUSLINE_SCRIPT,
  statusLineSetting,
  statusOf,
  usageFrom,
  userStatusLine,
} from './statusline';

/** How often the registry is read while it can end a state (working, background, needs you). E1 polled at 200 ms. */
const REGISTRY_POLL_MS = 250;
/** How often the registry is read while a session's first typed input waits for it (sprint 5.2, P5). */
const READY_POLL_MS = 100;

export interface ClaudeAdapterOptions {
  /** Where the registry lives; defaults to Claude Code's own (`registryDir`). Tests point it elsewhere. */
  readonly registryDir?: string;
  readonly pollMs?: number;
  /** How long a registry `idle` must hold after the last hook to end a turn (`HELD_IDLE_MS`). Tests shorten it. */
  readonly heldIdleMs?: number;
}

/**
 * Follows one session. Reports arrive wrapped with Canopy's id (sprint 2.1, P13); inside, Claude Code's `session_id`
 * is the conversation the session holds, which `/resume` and `/clear` change: a `SessionEnd` for the old one (which
 * the state rule ignores), then a `SessionStart` with the new id. From then on the watcher follows the new id, in the
 * registry and in reports, and ignores late ones from the old (trial on 2.1.337, sprint 2.1 Log).
 */
class ClaudeWatcher implements SessionWatcher {
  private rule: RuleState = INITIAL_RULE_STATE;
  /** When the conversation's last hook arrived (`Date.now()`): a registry `idle` that holds past it ends a turn (T1-6). */
  private lastHookAt = 0;
  /** A switch to a new, empty conversation (`/clear`): it becomes the one to resume at its first prompt. */
  private unsavedConversation = false;
  /** The latest status report for a conversation the session hasn't switched to yet: hooks are async, so it can lead. */
  private early: ReturnType<typeof statusOf>;
  private timer: NodeJS.Timeout | undefined;
  /** The last registry status read since polling started; undefined until the first read. */
  private lastStatus: string | undefined;
  private reading = false;
  /**
   * Where the session last compacts (sprint 2.11, P9), kept for a report that can't tell, such as the one at 0 right
   * after a compaction.
   */
  private compactPercent: number | undefined;
  /**
   * The latest output, kept while the session may still be at the folder-trust prompt (T1-18): until its first hook,
   * its exit or the prompt's words. Undefined from then on, when the output is no longer read.
   */
  private trustTail: string | undefined = '';
  /** The session sent a report or ended (T1-18): a registry read made for the trust prompt before then says nothing. */
  private started = false;
  /** Its turns, for *Activity* (sprint 5.19, P2). */
  private readonly turns: TurnTracker;
  /** T7-21: the tools its open turn runs now, for Fly. */
  private readonly running: RunningTools;

  constructor(
    /** The conversation it holds now (Claude Code's `session_id`). */
    private conversation: string,
    private readonly pid: number,
    private readonly events: SessionEvents,
    private readonly dir: string,
    private readonly pollMs: number,
    private readonly heldIdleMs: number,
    /** The session's own settings file, removed once it ends. */
    private readonly settingsPath: string | undefined,
    /** Where the session compacts, if its settings or Canopy's environment override it (sprint 2.11, P9; T2-26). */
    private readonly override: number | undefined,
  ) {
    this.running = new RunningTools((calls) => {
      this.events.fly({ type: 'running', calls });
    });
    this.turns = new TurnTracker((record) => {
      this.running.close(); // T7-21: a turn's record means it ended
      this.events.turn(record);
    });
    this.turns.conversation = conversation;
    // Sprint 7.7 (P12): what started each turn, for Fly's detail.
    this.turns.started = (opened) => {
      this.running.open(); // T7-21
      this.events.fly({ type: 'turn-start', ...opened });
    };
  }

  hook(payload: Readonly<Record<string, unknown>>): void {
    // Any report means the session started: the trust prompt was answered, or never shown (T1-18).
    this.trustTail = undefined;
    this.started = true;
    // The status line's report (ADR 0011): usage, never a change of state.
    const status = statusOf(payload);
    if (status !== undefined) {
      if (status.sessionId === this.conversation) this.report(status);
      else this.early = status;
      return;
    }
    const hook = asHookPayload(payload['hook']);
    if (hook === undefined) return;
    // The inbox, which `SessionStart`'s forwarder adds (sprint 5.4, P6): an absolute path of plain characters.
    const inbox = payload[ENVELOPE_INBOX_KEY];
    if (
      hook.hook_event_name === 'SessionStart' &&
      typeof inbox === 'string' &&
      /^\/[A-Za-z0-9/._-]+$/.test(inbox)
    ) {
      this.events.inbox(inbox);
    }
    if (hook.session_id !== this.conversation) {
      if (hook.hook_event_name !== 'SessionStart') return;
      this.switchTo(hook.session_id, hook.source);
    }
    if (
      hook.hook_event_name === 'UserPromptSubmit' &&
      typeof hook.prompt === 'string' &&
      isUserPrompt(hook.prompt)
    ) {
      if (this.unsavedConversation) {
        this.unsavedConversation = false;
        this.events.conversation(this.conversation);
      }
      this.events.prompt(hook.prompt);
    }
    // Sprint 5.19 (P2): a new, empty conversation has cost nothing yet; then the turn's own hooks, before the state
    // rule, so a `Stop` ends the turn as the agent's before the state does.
    if (hook.hook_event_name === 'SessionStart' && conversationStart(hook.source) === 'new') {
      this.turns.newConversation(hook.session_id);
    }
    this.turns.hook(hook);
    this.running.hook(hook); // T7-21: after the turn's own, which opens and ends it
    // An edit about to happen (sprint 5.12, P2), for the ownership warning.
    const edited = editedPath(hook);
    if (edited !== undefined) this.events.edit(edited);
    // A published artifact (sprint 2.12, P2): a link on the card, whatever the state.
    const artifact = publishedArtifact(hook as unknown as Readonly<Record<string, unknown>>);
    if (artifact !== undefined) {
      this.events.link({ kind: 'artifact', title: artifact.title }, artifact.url);
    }
    // Sprint 7.1 (P3): a dialog before the state that shows it, so Fly's card has it; a task as it's made or done.
    const raw = hook as unknown as Readonly<Record<string, unknown>>;
    const fly = flyEvent(raw);
    if (fly?.type === 'dialog') {
      // 7.2 (P8): the exact request it shows, keyed as the answering hook's.
      const request = requestKey(raw);
      this.events.fly(request === undefined ? fly : { ...fly, request });
    } else if (fly !== undefined) this.events.fly(fly);
    this.lastHookAt = Date.now();
    this.apply({ source: 'hook', payload: hook });
    // T2-29: the conversation it now holds, new or resumed, for the window's light; on every start but `/compact`'s,
    // a `--resume` launch's too, whose id is the one the watcher began with.
    if (hook.hook_event_name === 'SessionStart') {
      const start = conversationStart(hook.source);
      if (start !== undefined) this.events.conversationStart(start);
    }
  }

  private report(status: NonNullable<ReturnType<typeof statusOf>>): void {
    const { usage, limits, pullRequestUrl } = usageFrom(status.status, this.override);
    if (usage.compactPercent !== undefined) this.compactPercent = usage.compactPercent;
    if (usage.costUsd !== undefined) this.turns.cost(status.sessionId, usage.costUsd); // 5.19
    const point =
      usage.compactPercent === undefined &&
      usage.contextPercent !== undefined &&
      this.compactPercent !== undefined
        ? { compactPercent: this.compactPercent }
        : {};
    // Claude Code keeps the cost per conversation, so it's reported with the conversation it's for (ADR 0017).
    this.events.usage(
      { ...usage, ...point, conversationId: status.sessionId },
      limits,
      pullRequestUrl,
    );
  }

  /**
   * The session switched conversation. A resumed one can be reopened at once; a new one (`/clear`) only once it has a
   * prompt: until then `--resume` would find nothing (sprint 1.5 trial).
   */
  private switchTo(conversation: string, source: string | undefined): void {
    this.conversation = conversation;
    this.turns.conversation = conversation; // 5.19
    // The registry now carries the new id: its next read is a fresh baseline.
    this.lastStatus = undefined;
    this.unsavedConversation = source !== 'resume';
    if (!this.unsavedConversation) this.events.conversation(conversation);
    const early = this.early;
    this.early = undefined;
    if (early?.sessionId === conversation) this.report(early);
  }

  exit(): void {
    this.trustTail = undefined;
    this.started = true;
    this.stopReady();
    this.turns.exit(); // 5.19
    this.apply({ source: 'exit' });
  }

  /**
   * The session's output, read only for the folder-trust prompt (T1-18), until the session starts. Its words alone
   * don't make it *needs you*: the registry entry must be missing too, as it is while the prompt shows, so a resumed
   * conversation that prints them before its first hook can't.
   */
  output(data: string): void {
    if (this.trustTail === undefined) return;
    const tail = (this.trustTail + data).slice(-TRUST_TAIL);
    if (!showsTrustPrompt(tail)) {
      this.trustTail = tail;
      return;
    }
    this.trustTail = undefined;
    void readRegistryStatus(this.dir, this.pid, this.conversation).then((status) => {
      if (status === 'missing' && !this.started) this.apply({ source: 'trust' });
    });
  }

  dispose(): void {
    this.stopPolling();
    this.stopReady();
    if (this.settingsPath !== undefined) rmSync(this.settingsPath, { force: true });
  }

  // Ready for input (sprint 5.2, P5). Measured on 2.1.339 (sprint 5.2 Log): no hook fires at startup (2.1.346 sends
  // `SessionStart` with the entry, T1-18), and the folder trust prompt drops typed text. The registry entry appears only once that prompt is answered, `idle` about 70 ms
  // after the input box is drawn, and text typed then lands in the box. So the entry's first appearance is the signal.
  private readyTimer: NodeJS.Timeout | undefined;
  private readyReading = false;

  whenReady(onReady: () => void): void {
    if (this.readyTimer !== undefined || this.rule.light === 'exited') return;
    const check = async () => {
      if (this.readyReading) return;
      this.readyReading = true;
      try {
        const status = await readRegistryStatus(this.dir, this.pid, this.conversation);
        if (this.readyTimer === undefined || status === undefined || status === 'missing') return;
        this.stopReady();
        onReady();
      } finally {
        this.readyReading = false;
      }
    };
    this.readyTimer = setInterval(() => void check(), READY_POLL_MS);
    void check();
  }

  private stopReady(): void {
    if (this.readyTimer !== undefined) clearInterval(this.readyTimer);
    this.readyTimer = undefined;
  }

  private apply(signal: Signal): void {
    const rule = advance(this.rule, signal);
    const previous = this.rule.light;
    this.rule = rule;
    const next = rule.light;
    if (next === previous) return;
    // Sprint 5.19 (P2): a turn the state ended with no `Stop` (an Esc); one `Stop` ended is closed already.
    if (next === 'turn_ended' || next === 'idle') this.turns.stateEnded();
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
      const status = await readRegistryStatus(this.dir, this.pid, this.conversation);
      if (this.timer === undefined || status === undefined) return;
      const previous = this.lastStatus;
      this.lastStatus = status;
      // The first read is a baseline: the registry trails the hooks by 0.1–0.3 s, so a stale `idle` read just after a
      // prompt must not end the turn. Only a change counts.
      if (previous !== undefined && status !== previous) {
        this.apply({ source: 'registry', status, previous });
      } else if (
        heldIdleEndsTurn(this.rule.light, status, Date.now() - this.lastHookAt, this.heldIdleMs)
      ) {
        // `idle` since the first read, and no hook for a while: an Esc so early that the registry went `busy` →
        // `idle` before the prompt's hook arrived (T1-6, sprint 1.6 Log).
        this.apply({ source: 'registry', status });
      }
    } finally {
      this.reading = false;
    }
  }
}

export function createClaudeAdapter(options: ClaudeAdapterOptions = {}): AgentAdapter {
  let runDir: string | undefined;
  let scriptPath: string | undefined;
  let socketPath: string | undefined;
  /** Canopy's workflow plugin, for sessions whose repo has it on (sprint 5.3). */
  let workflowPlugin: string | undefined;
  /** The session API (sprint 5.4), for sessions launched with a secret. */
  let api: AgentContext['api'];
  /** Each session's own settings file (sprint 2.1): its status line carries the user's padding and refresh. */
  const settingsOf = (sessionId: string) => join(runDir ?? '', `claude-${sessionId}.json`);
  const dir = options.registryDir ?? registryDir(process.env);
  const pollMs = options.pollMs ?? REGISTRY_POLL_MS;
  const heldIdleMs = options.heldIdleMs ?? HELD_IDLE_MS;
  /** Each launched session's compaction override, from its settings or environment, until its watcher takes it. */
  const overrides = new Map<string, number | undefined>();

  return {
    id: 'claude',
    name: 'Claude Code',
    command: 'claude',
    checkArgs: checkClaudeArgs,
    checkPrompt: checkClaudePrompt,
    firstRun: claudeFirstRun, // sprint 4.3

    async prepare(context: AgentContext): Promise<void> {
      runDir = context.runDir;
      socketPath = context.socketPath;
      workflowPlugin = context.workflowPlugin;
      api = context.api;
      scriptPath = join(context.runDir, 'canopy-statusline.sh');
      await writeFile(scriptPath, STATUSLINE_SCRIPT, { mode: 0o700 });
      await chmod(scriptPath, 0o700);
    },

    launch(sessionId, baseEnv, launchOptions = {}) {
      if (runDir === undefined || scriptPath === undefined || socketPath === undefined) {
        throw new Error('the Claude adapter was not prepared');
      }
      // The user's own status line and compaction override, read-only, for the folder the session runs in (ADR 0011).
      const files =
        launchOptions.cwd === undefined ? [] : settingsFiles(launchOptions.cwd, baseEnv);
      const user = userStatusLine(files);
      const settingsPath = settingsOf(sessionId);
      overrides.set(sessionId, sessionCompactOverride(files, baseEnv));
      // The session API (sprint 5.4, P4): only with this launch's secret, so the API knows the caller.
      const secret = launchOptions.apiSecret;
      const withApi = api !== undefined && secret !== undefined ? api : undefined;
      writeFileSync(
        settingsPath,
        JSON.stringify(
          buildHookSettings(statusLineSetting(scriptPath, user), withApi?.tools),
          null,
          2,
        ),
        { mode: 0o600 },
      );
      return {
        args: claudeArgs(
          settingsPath,
          sessionId,
          launchOptions.resume,
          // T5-116: the ask line, with a user's own `--append-system-prompt` after it in the one flag.
          launchOptions.askWithOptions === true
            ? withAppendedLine(launchOptions.extraArgs ?? [], ASK_LINE)
            : launchOptions.extraArgs,
          launchOptions.workflow === true ? workflowPlugin : undefined,
          {
            ...(withApi === undefined ? {} : { mcpConfig: apiMcpConfig() }),
            ...(launchOptions.name === undefined ? {} : { name: launchOptions.name }),
          },
          launchOptions.prompt, // 5.21
          // 7.5, P2: only a mode `claude` takes; another is never passed.
          launchOptions.permissionMode !== undefined &&
            checkClaudePermissionMode(launchOptions.permissionMode) === undefined
            ? launchOptions.permissionMode
            : undefined,
        ),
        env: claudeEnv(
          baseEnv,
          socketPath,
          sessionId,
          user?.command,
          withApi === undefined || secret === undefined
            ? undefined
            : { socketPath: withApi.socketPath, secret },
          launchOptions.taskTools === true, // 7.1, P10
        ),
      };
    },

    // Sprint 5.6, ADR 0022: the post Claude Code's own `SendMessage` makes (P1), with no token.
    deliver(inbox, message) {
      return postToInbox(inbox, message);
    },

    // Sprint 5.17, P1: in 128-character pieces, so Claude Code takes it as typed and not as a paste.
    typeInput(write, text) {
      return typePrompt(write, text);
    },

    async openElsewhere(conversationId) {
      return (await findLiveSession(dir, conversationId)) !== undefined;
    },

    sessionOf(payload) {
      const session = payload[ENVELOPE_SESSION_KEY];
      return typeof session === 'string' && session !== '' ? session : undefined;
    },

    // Sprint 7.2 (P3): the answering hook's report, with the session's API secret.
    answering(payload) {
      const secret = payload[ENVELOPE_SECRET_KEY];
      return payload[ENVELOPE_ANSWER_KEY] === 1 && typeof secret === 'string'
        ? { secret }
        : undefined;
    },

    // Sprint 7.2 (P2): what Fly may answer it with.
    answerRequest(payload) {
      const hook = payload['hook'];
      return typeof hook === 'object' && hook !== null && !Array.isArray(hook)
        ? answerRequest(hook as Readonly<Record<string, unknown>>)
        : undefined;
    },

    // Sprint 7.2 (P7): the user's prompt from a Fly card, sent and confirmed (P1 (a)).
    sendInput(write, text, submitted) {
      return sendPrompt(write, text, submitted);
    },

    watch(sessionId, pid, events, conversationId = sessionId) {
      const override = overrides.get(sessionId);
      overrides.delete(sessionId);
      return new ClaudeWatcher(
        conversationId,
        pid,
        events,
        dir,
        pollMs,
        heldIdleMs,
        runDir === undefined ? undefined : settingsOf(sessionId),
        override,
      );
    },
  };
}

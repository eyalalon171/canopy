import { describe, expect, it } from 'vitest';

import {
  advance,
  asHookPayload,
  combinedState,
  HELD_IDLE_MS,
  heldIdleEndsTurn,
  hookState,
  INITIAL_RULE_STATE,
  isUserPrompt,
  nextState,
  registryState,
  type AgentState,
  type HookPayload,
  type Signal,
} from './state';

const event = (hook_event_name: string, extra: Partial<HookPayload> = {}): HookPayload => ({
  hook_event_name,
  session_id: 's1',
  ...extra,
});

const hook = (name: string, extra: Partial<HookPayload> = {}): Signal => ({
  source: 'hook',
  payload: event(name, extra),
});
const registry = (status: string, previous?: string): Signal =>
  previous === undefined
    ? { source: 'registry', status }
    : { source: 'registry', status, previous };

/** Runs signals from `start` and returns every state along the way. */
function run(start: AgentState, signals: readonly Signal[]): AgentState[] {
  const states: AgentState[] = [];
  let state = start;
  for (const signal of signals) {
    state = nextState(state, signal);
    states.push(state);
  }
  return states;
}

describe('hookState', () => {
  it('follows a plain turn: prompt → working → turn ended', () => {
    let state: AgentState = 'idle';
    state = hookState(state, event('UserPromptSubmit'));
    expect(state).toBe('working');
    state = hookState(state, event('PreToolUse', { tool_name: 'Read' }));
    expect(state).toBe('working');
    state = hookState(state, event('Stop'));
    expect(state).toBe('turn_ended');
  });

  it('needs you on a permission request, working again once the tool ran', () => {
    let state = hookState('working', event('PermissionRequest', { tool_name: 'Bash' }));
    expect(state).toBe('needs_you');
    state = hookState(state, event('PostToolUse', { tool_name: 'Bash' }));
    expect(state).toBe('working');
  });

  it('needs you when Claude asks a question, working again once answered', () => {
    let state = hookState('working', event('PreToolUse', { tool_name: 'AskUserQuestion' }));
    expect(state).toBe('needs_you');
    state = hookState(state, event('PostToolUse', { tool_name: 'AskUserQuestion' }));
    expect(state).toBe('working');
  });

  it('treats the late permission_prompt notification as needs you, other notifications as no change', () => {
    expect(
      hookState('working', event('Notification', { notification_type: 'permission_prompt' })),
    ).toBe('needs_you');
    expect(
      hookState('turn_ended', event('Notification', { notification_type: 'idle_prompt' })),
    ).toBe('turn_ended');
  });

  it('runs in the background when the turn ends with work still in flight', () => {
    const shell = { type: 'shell', status: 'running' };
    expect(hookState('working', event('Stop', { background_tasks: [shell] }))).toBe('background');
    expect(hookState('working', event('Stop', { background_tasks: [] }))).toBe('turn_ended');
    expect(
      hookState(
        'working',
        event('Stop', { background_tasks: [{ type: 'shell', status: 'completed' }] }),
      ),
    ).toBe('turn_ended');
    // A status Claude Code doesn't document yet counts as still running.
    expect(hookState('working', event('Stop', { background_tasks: [{ type: 'monitor' }] }))).toBe(
      'background',
    );
  });

  it("ends the turn when only an artifact's watch is left (sprint 2.12 trial, 2.1.340)", () => {
    // As every Stop after a publish lists it, cut from the trial's run.
    const watch = {
      id: 'sb1yh32w1',
      type: 'monitor',
      status: 'running',
      description:
        'live updates for artifact https://claude.ai/artifact/Aj9RfEWHkR1iJCUf67o9Wx (auto-armed on publish)',
    };
    const monitor = {
      id: 'bklecmxbp',
      type: 'monitor',
      status: 'running',
      description: 'e1 monitor completion marker',
      command: 'sleep 25; echo e1-monitor-done',
    };
    const stop = (tasks: object[]) =>
      hookState('working', event('Stop', { background_tasks: tasks }));
    expect(stop([watch])).toBe('turn_ended');
    // A real monitor, a shell or an agent beside it still runs in the background.
    expect(stop([watch, monitor])).toBe('background');
    expect(stop([watch, { type: 'shell', status: 'running' }])).toBe('background');
    expect(stop([watch, { type: 'subagent', status: 'running' }])).toBe('background');
    // A watch with a command, or another description, counts as work: the light falls back to background.
    expect(stop([{ ...watch, command: 'x' }])).toBe('background');
    expect(stop([{ ...watch, description: 'live comments on artifact x' }])).toBe('background');
    expect(stop([{ ...watch, type: 'shell' }])).toBe('background');
  });

  it('needs you when the turn fails (an API error or a limit)', () => {
    expect(hookState('working', event('StopFailure'))).toBe('needs_you');
  });

  it('marks session end as exited, which is final', () => {
    const exited = hookState('working', event('SessionEnd', { reason: 'prompt_input_exit' }));
    expect(exited).toBe('exited');
    expect(hookState(exited, event('UserPromptSubmit'))).toBe('exited');
  });

  it("doesn't end the session when /resume or /clear switch its conversation (sprint 2.1, P13)", () => {
    expect(hookState('turn_ended', event('SessionEnd', { reason: 'resume' }))).toBe('turn_ended');
    expect(hookState('idle', event('SessionEnd', { reason: 'clear' }))).toBe('idle');
    expect(hookState('idle', event('SessionEnd', { reason: 'other' }))).toBe('exited');
  });

  it('keeps an in-flight state across SessionStart (e.g. a resume) and ignores unknown events', () => {
    expect(hookState('working', event('SessionStart', { source: 'resume' }))).toBe('working');
    expect(hookState('turn_ended', event('SessionStart', { source: 'startup' }))).toBe('idle');
    expect(hookState('working', event('SomeFutureEvent'))).toBe('working');
  });
});

describe('isUserPrompt', () => {
  it("tells the user's prompts from the ones Claude Code submits to wake itself", () => {
    expect(isUserPrompt('fix the bug')).toBe(true);
    expect(
      isUserPrompt('<task-notification>\n<status>completed</status>\n</task-notification>'),
    ).toBe(false);
  });

  it("isn't another session's message, which starts or joins a turn with its own UserPromptSubmit (sprint 5.6, P1)", () => {
    expect(
      isUserPrompt(
        '<cross-session-message from="canopy" from-name="canopy-5.4" from-mode="prompting">\nT5-5 merged\n</cross-session-message>',
      ),
    ).toBe(false);
  });

  it("isn't a subagent's hand-back, which labelled two sessions on 2.1.341 (sprint 5.14, P1)", () => {
    // The prompt's start as queued in a session's transcript, its report and agent id made up.
    expect(
      isUserPrompt(
        '<agent-message from="a0123456789abcdef">\n[Subagent hand-back] The text below is the final report of a subagent this session delegated to.\n  ok\n</agent-message>',
      ),
    ).toBe(false);
  });
});

describe('registryState', () => {
  it('maps the statuses E1 saw, and says nothing about unknown ones', () => {
    expect(registryState('busy')).toBe('working');
    expect(registryState('shell')).toBe('background');
    expect(registryState('idle')).toBe('turn_ended');
    expect(registryState('waiting')).toBe('needs_you');
    expect(registryState('missing')).toBe('exited');
    expect(registryState('something-new')).toBeUndefined();
  });
});

describe('combinedState', () => {
  it('lets hooks set the state and the registry only end a working turn', () => {
    expect(combinedState('turn_ended', 'hook', 'working')).toBe('working');
    expect(combinedState('working', 'registry', 'turn_ended')).toBe('turn_ended');
    expect(combinedState('needs_you', 'registry', 'turn_ended')).toBe('turn_ended');
    expect(combinedState('needs_you', 'registry', 'working')).toBe('needs_you');
    expect(combinedState('turn_ended', 'registry', 'working')).toBe('turn_ended');
    expect(combinedState('exited', 'hook', 'working')).toBe('exited');
  });

  it('lets the registry end a wait the user answered, and only from needs you (T1-8)', () => {
    expect(combinedState('needs_you', 'registry', 'working', 'needs_you')).toBe('working');
    expect(combinedState('needs_you', 'registry', 'working', 'turn_ended')).toBe('needs_you');
    expect(combinedState('needs_you', 'registry', 'working', undefined)).toBe('needs_you');
    expect(combinedState('turn_ended', 'registry', 'working', 'needs_you')).toBe('turn_ended');
  });
});

describe('nextState (the ADR 0003 rule)', () => {
  it('turns working when a permission prompt is approved, long before the tool ends (measured, sprint 2.4 Log)', () => {
    // 2.1.337: PermissionRequest; registry waiting; approved; registry busy 0.15 s later; PostToolUse 10 s later.
    expect(
      run('idle', [
        hook('UserPromptSubmit'),
        registry('busy', 'idle'),
        hook('PreToolUse', { tool_name: 'Bash' }),
        hook('PermissionRequest', { tool_name: 'Bash' }),
        registry('waiting', 'busy'),
        registry('busy', 'waiting'),
        hook('PostToolUse', { tool_name: 'Bash' }),
        hook('Stop'),
      ]),
    ).toEqual([
      'working',
      'working',
      'working',
      'needs_you',
      'needs_you',
      'working',
      'working',
      'turn_ended',
    ]);
  });

  it('keeps needs you on a busy read that came from before the prompt', () => {
    expect(
      run('working', [hook('PermissionRequest', { tool_name: 'Bash' }), registry('busy', 'idle')]),
    ).toEqual(['needs_you', 'needs_you']);
  });

  it('ends a turn on an interrupt: no hook, the registry goes busy → idle', () => {
    expect(run('idle', [hook('UserPromptSubmit'), registry('busy'), registry('idle')])).toEqual([
      'working',
      'working',
      'turn_ended',
    ]);
  });

  it('follows background work: Stop with a running shell, the wake-up turn, the final Stop (measured sequence)', () => {
    const shell = { type: 'shell', status: 'running' };
    expect(
      run('idle', [
        hook('UserPromptSubmit', { prompt: 'run it in the background' }),
        registry('busy'),
        hook('PreToolUse', { tool_name: 'Bash' }),
        hook('PostToolUse', { tool_name: 'Bash' }),
        registry('shell'),
        hook('Stop', { background_tasks: [shell] }),
        registry('busy'),
        hook('UserPromptSubmit', { prompt: '<task-notification>…</task-notification>' }),
        registry('idle'),
        hook('Stop', { background_tasks: [] }),
      ]),
    ).toEqual([
      'working',
      'working',
      'working',
      'working',
      'working',
      'background',
      'background',
      'working',
      'turn_ended',
      'turn_ended',
    ]);
  });

  it('ends background work the registry says is over, when no hook comes (e.g. the user stopped it)', () => {
    expect(
      run('working', [
        hook('Stop', { background_tasks: [{ type: 'shell', status: 'running' }] }),
        registry('idle'),
      ]),
    ).toEqual(['background', 'turn_ended']);
  });

  it('ends a question or permission prompt dismissed with Esc: no hook, the registry goes waiting → idle', () => {
    expect(
      run('idle', [
        hook('UserPromptSubmit'),
        registry('busy'),
        hook('PreToolUse', { tool_name: 'AskUserQuestion' }),
        registry('waiting'),
        registry('idle'),
      ]),
    ).toEqual(['working', 'working', 'needs_you', 'needs_you', 'turn_ended']);
    expect(
      run('working', [
        hook('PermissionRequest', { tool_name: 'Bash' }),
        registry('waiting'),
        registry('idle'),
      ]),
    ).toEqual(['needs_you', 'needs_you', 'turn_ended']);
  });

  it('ignores registry changes that would contradict the hooks', () => {
    expect(
      run('idle', [
        hook('UserPromptSubmit'),
        hook('PermissionRequest', { tool_name: 'Bash' }),
        registry('busy'),
        registry('waiting'),
      ]),
    ).toEqual(['working', 'needs_you', 'needs_you', 'needs_you']);
  });

  it('shows a manual /compact as working until the registry goes idle (measured, sprint 2.7 Log)', () => {
    // 2.1.337: registry busy, PreCompact (manual), then 2–6 s later registry idle with SessionStart (compact), same
    // id; no UserPromptSubmit or Stop.
    expect(
      run('turn_ended', [
        registry('busy', 'idle'),
        hook('PreCompact', { trigger: 'manual' }),
        hook('SessionStart', { source: 'compact' }),
        registry('idle', 'busy'),
      ]),
    ).toEqual(['turn_ended', 'working', 'working', 'turn_ended']);
    expect(
      run('idle', [
        hook('PreCompact', { trigger: 'manual' }),
        registry('idle', 'busy'),
        hook('SessionStart', { source: 'compact' }),
      ]),
    ).toEqual(['working', 'turn_ended', 'turn_ended']);
  });

  it('keeps an automatic compaction mid-turn working until the turn ends, in either hook order', () => {
    const auto = hook('PreCompact', { trigger: 'auto' });
    const compacted = hook('SessionStart', { source: 'compact' });
    expect(run('working', [auto, compacted, hook('Stop')])).toEqual([
      'working',
      'working',
      'turn_ended',
    ]);
    expect(run('working', [compacted, auto, hook('Stop')])).toEqual([
      'working',
      'working',
      'turn_ended',
    ]);
  });

  it("doesn't lose background work to a /compact", () => {
    expect(
      run('background', [
        hook('PreCompact', { trigger: 'manual' }),
        hook('SessionStart', { source: 'compact' }),
      ]),
    ).toEqual(['background', 'background']);
  });

  it("doesn't let the registry start a turn or report an exit", () => {
    expect(run('idle', [registry('busy')])).toEqual(['idle']);
    expect(run('working', [registry('missing')])).toEqual(['working']);
    expect(run('working', [registry('something-new')])).toEqual(['working']);
  });

  it('turns exited on the process exit, even without SessionEnd (a killed session)', () => {
    expect(run('working', [{ source: 'exit' }])).toEqual(['exited']);
    expect(run('needs_you', [{ source: 'exit' }])).toEqual(['exited']);
  });

  it('ignores every signal after the exit', () => {
    expect(
      run('working', [{ source: 'exit' }, hook('UserPromptSubmit'), registry('idle')]),
    ).toEqual(['exited', 'exited', 'exited']);
  });
});

// Sprint 1.6 (T1-9): background agents. The sequences are the planning trials' (sprint 1.6 Log), on 2.1.337.
const AGENT = { agent_id: 'a1', agent_type: 'general-purpose' };
const agentStop = hook('Stop', {
  background_tasks: [{ type: 'subagent', status: 'running' }],
});
const wake = hook('UserPromptSubmit', { prompt: '<task-notification>\n<task-id>a1</task-id>' });

/** Runs signals through `advance` from a fresh session and returns every light along the way. */
function runRule(signals: readonly Signal[]): AgentState[] {
  const lights: AgentState[] = [];
  let rule = INITIAL_RULE_STATE;
  for (const signal of signals) {
    rule = advance(rule, signal);
    lights.push(rule.light);
  }
  return lights;
}

describe('background agents (advance)', () => {
  it("stays background through the agent's own tool calls, until it wakes the session (trial 1)", () => {
    expect(
      runRule([
        hook('UserPromptSubmit', { prompt: 'start an agent' }),
        hook('PreToolUse', { tool_name: 'Agent' }),
        hook('PostToolUse', { tool_name: 'Agent' }),
        agentStop,
        hook('PreToolUse', { tool_name: 'Bash', ...AGENT }),
        hook('PostToolUse', { tool_name: 'Bash', ...AGENT }),
        hook('PreToolUse', { tool_name: 'Glob', ...AGENT }),
        hook('PostToolUseFailure', { tool_name: 'Glob', ...AGENT }),
        wake,
        registry('idle', 'busy'),
        hook('Stop', { background_tasks: [] }),
      ]),
    ).toEqual([
      'working',
      'working',
      'working',
      'background',
      'background',
      'background',
      'background',
      'background',
      'working',
      'turn_ended',
      'turn_ended',
    ]);
  });

  it("needs you at the agent's prompt, background again once answered (trial 2)", () => {
    expect(
      runRule([
        hook('UserPromptSubmit', { prompt: 'start an agent' }),
        agentStop,
        hook('PreToolUse', { tool_name: 'Bash', ...AGENT }),
        // The registry went `waiting` before the hook arrived: nothing to end yet.
        registry('waiting', 'busy'),
        hook('PermissionRequest', { tool_name: 'Bash', ...AGENT }),
        // The approval: registry `busy` first, then the agent's `PostToolUse`.
        registry('busy', 'waiting'),
        hook('PostToolUse', { tool_name: 'Bash', ...AGENT }),
        // The agent ends: the registry blinks `idle`, then the wake.
        registry('idle', 'busy'),
        wake,
        hook('Stop', { background_tasks: [] }),
      ]),
    ).toEqual([
      'working',
      'background',
      'background',
      'background',
      'needs_you',
      'background',
      'background',
      'turn_ended',
      'working',
      'turn_ended',
    ]);
  });

  it("returns to background when the agent's tool hook comes before the registry", () => {
    expect(
      runRule([
        hook('UserPromptSubmit'),
        agentStop,
        hook('PermissionRequest', { tool_name: 'Bash', ...AGENT }),
        hook('PostToolUse', { tool_name: 'Bash', ...AGENT }),
        registry('busy', 'waiting'),
      ]),
    ).toEqual(['working', 'background', 'needs_you', 'background', 'background']);
  });

  it("asks for you on the agent's question too, then back to background", () => {
    expect(
      runRule([
        hook('UserPromptSubmit'),
        agentStop,
        hook('PreToolUse', { tool_name: 'AskUserQuestion', ...AGENT }),
        hook('PostToolUse', { tool_name: 'AskUserQuestion', ...AGENT }),
      ]),
    ).toEqual(['working', 'background', 'needs_you', 'background']);
  });

  it('works on a prompt the user types while the agent runs; its Stop decides again', () => {
    expect(
      runRule([
        hook('UserPromptSubmit'),
        agentStop,
        hook('PermissionRequest', { tool_name: 'Bash', ...AGENT }),
        hook('UserPromptSubmit', { prompt: 'something else' }),
        hook('PreToolUse', { tool_name: 'Read', ...AGENT }),
        agentStop,
      ]),
    ).toEqual(['working', 'background', 'needs_you', 'working', 'working', 'background']);
  });

  it('keeps a subagent inside a running turn as before: working, needs you, working', () => {
    expect(
      runRule([
        hook('UserPromptSubmit'),
        hook('PreToolUse', { tool_name: 'Agent' }),
        hook('PreToolUse', { tool_name: 'Bash', ...AGENT }),
        hook('PermissionRequest', { tool_name: 'Bash', ...AGENT }),
        registry('busy', 'waiting'),
        hook('PostToolUse', { tool_name: 'Bash', ...AGENT }),
        hook('PostToolUse', { tool_name: 'Agent' }),
        hook('Stop'),
      ]),
    ).toEqual([
      'working',
      'working',
      'working',
      'needs_you',
      'working',
      'working',
      'working',
      'turn_ended',
    ]);
  });

  it('leaves a needs you that came in a turn as before, and a background shell too', () => {
    expect(
      runRule([
        hook('UserPromptSubmit'),
        hook('PermissionRequest', { tool_name: 'Bash' }),
        registry('busy', 'waiting'),
      ]),
    ).toEqual(['working', 'needs_you', 'working']);
    expect(
      runRule([
        hook('UserPromptSubmit'),
        hook('Stop', { background_tasks: [{ type: 'shell', status: 'running' }] }),
        registry('idle', 'shell'),
      ]),
    ).toEqual(['working', 'background', 'turn_ended']);
  });

  it("never lets a subagent's tool call start a turn", () => {
    for (const light of ['idle', 'turn_ended', 'background'] as const) {
      expect(hookState(light, event('PreToolUse', { tool_name: 'Bash', ...AGENT }))).toBe(light);
      expect(hookState(light, event('PostToolUse', { tool_name: 'Bash', ...AGENT }))).toBe(light);
    }
    // Without an agent id it's the session's own turn, as before.
    expect(hookState('turn_ended', event('PreToolUse', { tool_name: 'Bash' }))).toBe('working');
    // An empty id is no id.
    expect(hookState('background', event('PreToolUse', { tool_name: 'Bash', agent_id: '' }))).toBe(
      'working',
    );
  });

  it('forgets the ended turn once the light leaves background and needs you', () => {
    let rule = advance(INITIAL_RULE_STATE, hook('UserPromptSubmit'));
    rule = advance(rule, agentStop);
    expect(rule).toEqual({ light: 'background', afterTurn: true });
    rule = advance(rule, wake);
    expect(rule).toEqual({ light: 'working', afterTurn: false });
    rule = advance(rule, hook('PermissionRequest', { tool_name: 'Bash', ...AGENT }));
    expect(rule).toEqual({ light: 'needs_you', afterTurn: false, asked: 'Bash' });
  });
});

// T1-10: a permission prompt's `PreToolUse` arriving after its `PermissionRequest`.
describe('a late PreToolUse (advance)', () => {
  const input = { command: 'touch e1-esc.txt', description: 'Create empty file e1-esc.txt' };
  const pre = hook('PreToolUse', { tool_name: 'Bash', tool_input: input });
  const asked = hook('PermissionRequest', { tool_name: 'Bash', tool_input: input });

  it("keeps needs you through the asked call's late PreToolUse, until Esc (`pnpm e1 checks` run, 2026-12-07)", () => {
    // Cut from the run's `dialogs` scenario: the `PreToolUse` came 72 ms after the `PermissionRequest`, and the
    // registry's `waiting` between them; Esc 0.8 s later.
    expect(
      runRule([
        hook('UserPromptSubmit', { prompt: 'touch a file' }),
        registry('busy', 'idle'),
        asked,
        registry('waiting', 'busy'),
        pre,
        registry('idle', 'waiting'),
      ]),
    ).toEqual(['working', 'working', 'needs_you', 'needs_you', 'needs_you', 'turn_ended']);
  });

  it('still ends the wait on an approval, in either order', () => {
    expect(runRule([hook('UserPromptSubmit'), asked, pre, registry('busy', 'waiting')])).toEqual([
      'working',
      'needs_you',
      'needs_you',
      'working',
    ]);
    expect(
      runRule([hook('UserPromptSubmit'), pre, asked, hook('PostToolUse', { tool_name: 'Bash' })]),
    ).toEqual(['working', 'working', 'needs_you', 'working']);
  });

  it('lets a PreToolUse for another call end needs you, as before', () => {
    const other = hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
    expect(runRule([hook('UserPromptSubmit'), asked, other])).toEqual([
      'working',
      'needs_you',
      'working',
    ]);
    expect(
      runRule([hook('UserPromptSubmit'), asked, hook('PreToolUse', { tool_name: 'Read' })]),
    ).toEqual(['working', 'needs_you', 'working']);
  });

  it('skips the late PreToolUse once, and forgets the call when the wait ends', () => {
    expect(runRule([hook('UserPromptSubmit'), asked, pre, pre])).toEqual([
      'working',
      'needs_you',
      'needs_you',
      'working',
    ]);
    let rule = advance(INITIAL_RULE_STATE, hook('UserPromptSubmit'));
    rule = advance(rule, asked);
    rule = advance(rule, registry('busy', 'waiting'));
    expect(rule).toEqual({ light: 'working', afterTurn: false });
    expect(advance(rule, pre).light).toBe('working');
  });

  it("keeps a background agent's prompt answerable back to background", () => {
    const agentPre = hook('PreToolUse', { tool_name: 'Bash', tool_input: input, ...AGENT });
    const agentAsked = hook('PermissionRequest', {
      tool_name: 'Bash',
      tool_input: input,
      ...AGENT,
    });
    expect(
      runRule([
        hook('UserPromptSubmit'),
        agentStop,
        agentAsked,
        agentPre,
        registry('busy', 'waiting'),
      ]),
    ).toEqual(['working', 'background', 'needs_you', 'needs_you', 'background']);
  });
});

// Sprint 1.6 (T1-6): an Esc before the adapter's first registry read.
describe('heldIdleEndsTurn', () => {
  it('ends a working turn once idle has held for a second after the last hook', () => {
    expect(heldIdleEndsTurn('working', 'idle', HELD_IDLE_MS)).toBe(true);
    expect(heldIdleEndsTurn('working', 'idle', HELD_IDLE_MS + 500)).toBe(true);
  });

  it('waits out the registry lagging a prompt: up to 0.11 s measured', () => {
    expect(heldIdleEndsTurn('working', 'idle', 110)).toBe(false);
    expect(heldIdleEndsTurn('working', 'idle', HELD_IDLE_MS - 1)).toBe(false);
  });

  it('says nothing about any other light or status', () => {
    for (const light of ['background', 'needs_you', 'turn_ended', 'idle', 'exited'] as const) {
      expect(heldIdleEndsTurn(light, 'idle', 5000)).toBe(false);
    }
    expect(heldIdleEndsTurn('working', 'busy', 5000)).toBe(false);
    expect(heldIdleEndsTurn('working', 'waiting', 5000)).toBe(false);
  });

  it('ends the turn through the usual registry signal', () => {
    expect(nextState('working', registry('idle'))).toBe('turn_ended');
  });
});

describe('asHookPayload', () => {
  it('accepts objects with an event name and a session id', () => {
    expect(asHookPayload({ hook_event_name: 'Stop', session_id: 'x', extra: 1 })).toMatchObject({
      hook_event_name: 'Stop',
    });
  });

  it('rejects anything else', () => {
    expect(asHookPayload(null)).toBeUndefined();
    expect(asHookPayload('Stop')).toBeUndefined();
    expect(asHookPayload([])).toBeUndefined();
    expect(asHookPayload({ hook_event_name: 'Stop' })).toBeUndefined();
  });
});

// T1-18: the folder-trust prompt, measured on 2.1.346 (T1-18's trial).
describe('the folder-trust prompt (advance)', () => {
  const trust: Signal = { source: 'trust' };

  it('needs you while it shows, and is idle once the session starts, in either order', () => {
    expect(
      runRule([trust, registry('idle', 'missing'), hook('SessionStart', { source: 'startup' })]),
    ).toEqual(['needs_you', 'idle', 'idle']);
    expect(
      runRule([trust, hook('SessionStart', { source: 'startup' }), registry('idle', 'missing')]),
    ).toEqual(['needs_you', 'idle', 'idle']);
  });

  it('keeps needs you while the registry entry is missing, and through the signal again', () => {
    expect(runRule([trust, registry('missing'), trust])).toEqual([
      'needs_you',
      'needs_you',
      'needs_you',
    ]);
  });

  it('is exited when the user answers No, exit or Esc: the process ends with no hook', () => {
    expect(runRule([trust, { source: 'exit' }, registry('idle', 'missing')])).toEqual([
      'needs_you',
      'exited',
      'exited',
    ]);
  });

  it('goes on as any session once started: a first prompt works', () => {
    expect(
      runRule([
        trust,
        registry('idle', 'missing'),
        registry('busy', 'idle'),
        hook('UserPromptSubmit'),
      ]),
    ).toEqual(['needs_you', 'idle', 'idle', 'working']);
    // A first prompt's hook straight after the start (sprint 5.21) starts the turn, as from idle.
    expect(runRule([trust, hook('UserPromptSubmit', { prompt: 'go' })])).toEqual([
      'needs_you',
      'working',
    ]);
  });

  it('says nothing to a session that already started', () => {
    expect(runRule([hook('SessionStart'), hook('UserPromptSubmit'), trust])).toEqual([
      'idle',
      'working',
      'working',
    ]);
    expect(runRule([hook('UserPromptSubmit'), hook('Stop'), trust])).toEqual([
      'working',
      'turn_ended',
      'turn_ended',
    ]);
    expect(nextState('turn_ended', trust)).toBe('turn_ended');
    expect(nextState('idle', trust)).toBe('needs_you');
  });

  it("isn't remembered once the session starts: a later wait is a turn's", () => {
    let rule = advance(INITIAL_RULE_STATE, trust);
    expect(rule.trust).toBe(true);
    rule = advance(rule, registry('idle', 'missing'));
    expect(rule).toEqual(INITIAL_RULE_STATE);
    rule = advance(rule, hook('UserPromptSubmit'));
    rule = advance(rule, hook('PermissionRequest', { tool_name: 'Bash' }));
    expect(rule.light).toBe('needs_you');
    expect(rule.trust).toBeUndefined();
    // An approval ends it as for any permission prompt: the registry waiting → busy.
    expect(advance(rule, registry('busy', 'waiting')).light).toBe('working');
  });
});

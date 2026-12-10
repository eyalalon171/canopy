/**
 * The state rule the harness scores. It is Canopy's own: the Claude adapter's `state.ts` (ADR 0003, task T1-3), so
 * `pnpm e1 merge` re-scores exactly what the app runs. "Finished" vs "idle" is Canopy's own "has the user viewed it"
 * flag, so it isn't derived here (sprint 0.2 Log, 2026-12-04).
 */
export {
  advance,
  asHookPayload,
  hasBackgroundWork,
  combinedState,
  fromSubagent,
  HELD_IDLE_MS,
  heldIdleEndsTurn,
  hookState as nextState,
  INITIAL_RULE_STATE,
  // Sprint 2.12: an artifact's watch isn't background work.
  isArtifactWatch,
  // Sprint 5.14: the prompts Claude Code submits itself, which never label a session.
  isUserPrompt,
  nextState as signalState,
  registryState,
  toolCall,
  type RuleState,
  type Signal,
  type AgentState as SignalState,
  type HookPayload,
} from '../../../src/main/agents/claude/state.ts';

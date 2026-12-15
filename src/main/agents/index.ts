/**
 * The agents Canopy can run (ADR 0004). Code outside `src/main/agents/` imports from here, never from an adapter's
 * own folder.
 */
import type { AgentAdapter } from './adapter';
import { createClaudeAdapter } from './claude';

export type {
  AgentAdapter,
  AgentContext,
  AgentFirstRun,
  AgentMessage,
  AgentRequest, // 7.2
  AgentState,
  LaunchOptions,
  LaunchSpec,
  SendOutcome, // 7.2
  SessionEvents,
  SessionWatcher,
} from './adapter';

/** The adapter new sessions use. Only Claude Code's is built; others can be contributed. */
export function defaultAdapter(): AgentAdapter {
  return createClaudeAdapter();
}

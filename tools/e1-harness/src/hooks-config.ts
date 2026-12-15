/**
 * Builds the settings object passed to `claude --settings` (ADR 0003: hooks are injected per session; the user's
 * own settings are never written).
 *
 * Two transports are compared in E1 (sprint 0.2, P5):
 * - `http`: Claude Code POSTs the payload to a local URL. No process per event, but the hook is synchronous.
 * - `command`: an async command hook runs a small script that forwards the payload to a Unix socket. Never blocks
 *   Claude, but starts a process per event.
 *
 * Every hook here only observes: it must never return a decision (allow, deny, block), so the listener answers `{}`
 * and the command script prints nothing.
 */

/** Events that take a matcher: `*` matches every tool, notification type or reason. */
const MATCHER_EVENTS = [
  'SessionStart',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'Notification',
  'StopFailure',
  'SessionEnd',
  // Sprint 2.7: `/compact` sends it (`trigger` manual or auto), then a `SessionStart` with `source: compact`.
  'PreCompact',
] as const;

/** Events without matcher support. */
// Sprint 7.1: Claude's task list, for Fly's feed; fired only with CLAUDE_CODE_ENABLE_TODO_TOOLS=1.
const PLAIN_EVENTS = ['UserPromptSubmit', 'Stop', 'TaskCreated', 'TaskCompleted'] as const;

export const OBSERVED_EVENTS: readonly string[] = [...MATCHER_EVENTS, ...PLAIN_EVENTS];

export type Transport =
  | { readonly kind: 'http'; readonly url: string; readonly timeoutSeconds: number }
  | { readonly kind: 'command'; readonly command: string };

type Handler =
  | { type: 'http'; url: string; timeout: number }
  | { type: 'command'; command: string; async: true }
  // Sprint 7.2: Canopy's answering hook, synchronous, whose reply Claude Code reads.
  | { type: 'command'; command: string; timeout: number };

interface MatcherGroup {
  matcher?: string;
  hooks: Handler[];
}

export interface HookSettings {
  hooks: Record<string, MatcherGroup[]>;
}

function handlerFor(transport: Transport): Handler {
  return transport.kind === 'http'
    ? { type: 'http', url: transport.url, timeout: transport.timeoutSeconds }
    : { type: 'command', command: transport.command, async: true };
}

/**
 * Settings that send every observed event over each given transport. With both transports in one file, every event
 * arrives twice — once per transport — so the two can be compared on the same events.
 */
export function buildHookSettings(transports: Transport | readonly Transport[]): HookSettings {
  const list: readonly Transport[] = Array.isArray(transports) ? transports : [transports];
  const handlers = list.map(handlerFor);
  const hooks: Record<string, MatcherGroup[]> = {};
  for (const event of MATCHER_EVENTS) hooks[event] = [{ matcher: '*', hooks: [...handlers] }];
  for (const event of PLAIN_EVENTS) hooks[event] = [{ hooks: [...handlers] }];
  return { hooks };
}

/** Quotes a string for a POSIX shell. */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/**
 * Sprint 7.2: adds Canopy's answering hook beside `PermissionRequest`'s own handlers, as the adapter's settings do
 * (`src/main/agents/claude/hooks.ts`): a synchronous command, so Claude Code reads its reply, for at most `timeout`
 * seconds. The only hook here that may answer.
 */
export function withAnsweringHook(settings: HookSettings, command: string, timeout: number): void {
  settings.hooks['PermissionRequest']?.[0]?.hooks.push({ type: 'command', command, timeout });
}

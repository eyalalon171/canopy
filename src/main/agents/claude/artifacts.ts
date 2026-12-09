/**
 * A Claude artifact a session published (sprint 2.12, P2; ADR 0003, amended): its address and title, from the
 * publish's `PostToolUse`. Claude-specific, so the window sees only a session link of kind `artifact` and its title;
 * main keeps the address.
 *
 * Measured on 2.1.340 (sprint 2.12 Log): `PostToolUse` for `mcp__claude-artifacts__publish_version` carries
 * `mcp_server: {name: "claude-artifacts", source: "dynamic"}`, and its `tool_response` is a list of text blocks whose
 * first is JSON with `slug`, `title`, `url` (`https://claude.ai/artifact/<id>`), `read` and `wake`. Any tool of that
 * server answering so counts (`publish_files` and `edit_version` too; maintainer, 2026-12-09), not one named tool.
 */

/** Claude Code's own artifacts server, as hooks name it. */
const SERVER = 'claude-artifacts';
const TOOL_PREFIX = `mcp__${SERVER}__`;

export interface PublishedArtifact {
  readonly url: string;
  readonly title: string;
}

/** Whether a hook's tool call went to the artifacts server: by its `mcp_server`, or the tool's name when absent. */
function fromArtifactsServer(payload: Readonly<Record<string, unknown>>): boolean {
  const server = payload['mcp_server'];
  if (typeof server === 'object' && server !== null) {
    return (server as { name?: unknown }).name === SERVER;
  }
  const tool = payload['tool_name'];
  return typeof tool === 'string' && tool.startsWith(TOOL_PREFIX);
}

/** The JSON in a tool response's first text block, or undefined. */
function firstJson(response: unknown): unknown {
  if (!Array.isArray(response)) return undefined;
  const first: unknown = response[0];
  if (typeof first !== 'object' || first === null) return undefined;
  const { type, text } = first as { type?: unknown; text?: unknown };
  if (type !== 'text' || typeof text !== 'string') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The longest title kept: it only fills a tooltip. */
const MAX_TITLE = 200;

/**
 * The artifact a hook payload says was published, or undefined: only a `PostToolUse` of the artifacts server whose
 * answer carries an `https` `url` and a `title`. The payload is untrusted JSON.
 */
export function publishedArtifact(
  payload: Readonly<Record<string, unknown>>,
): PublishedArtifact | undefined {
  if (payload['hook_event_name'] !== 'PostToolUse' || !fromArtifactsServer(payload)) {
    return undefined;
  }
  const answer = firstJson(payload['tool_response']);
  if (typeof answer !== 'object' || answer === null) return undefined;
  const { url, title } = answer as { url?: unknown; title?: unknown };
  if (typeof url !== 'string' || typeof title !== 'string') return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:') return undefined;
  return { url: parsed.href, title: title.trim().slice(0, MAX_TITLE) };
}

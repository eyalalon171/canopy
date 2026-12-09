import { describe, expect, it } from 'vitest';

import { publishedArtifact } from './artifacts';

const URL_ = 'https://claude.ai/artifact/Aj9RfEWHkR1iJCUf67o9Wx';

/** The trial's publish (2.1.340, sprint 2.12 Log), cut to the fields read. */
function publish(
  extra: Record<string, unknown> = {},
  answer: unknown = { title: 'Canopy e1 probe', url: URL_ },
) {
  return {
    hook_event_name: 'PostToolUse',
    session_id: 's',
    tool_name: 'mcp__claude-artifacts__publish_version',
    mcp_server: { name: 'claude-artifacts', source: 'dynamic' },
    tool_response: [
      { type: 'text', text: JSON.stringify(answer) },
      { type: 'text', text: "Once this session's watch on this artifact connects, …" },
    ],
    ...extra,
  };
}

describe('publishedArtifact', () => {
  it("reads the link and title from the publish's answer", () => {
    expect(publishedArtifact(publish())).toEqual({ url: URL_, title: 'Canopy e1 probe' });
  });

  it('takes any tool of the artifacts server, by its server or its name', () => {
    expect(
      publishedArtifact(publish({ tool_name: 'mcp__claude-artifacts__edit_version' })),
    ).toBeDefined();
    const unnamed: Record<string, unknown> = publish({
      tool_name: 'mcp__claude-artifacts__publish_files',
    });
    delete unnamed['mcp_server'];
    expect(publishedArtifact(unnamed)).toBeDefined();
  });

  it('ignores other servers, other events, and answers without an https url and a title', () => {
    expect(
      publishedArtifact(publish({ mcp_server: { name: 'other', source: 'user' } })),
    ).toBeUndefined();
    expect(
      publishedArtifact(
        publish({ mcp_server: undefined, tool_name: 'mcp__other__publish_version' }),
      ),
    ).toBeUndefined();
    expect(publishedArtifact(publish({ hook_event_name: 'PreToolUse' }))).toBeUndefined();
    expect(publishedArtifact(publish({}, { title: 'x' }))).toBeUndefined();
    expect(publishedArtifact(publish({}, { url: URL_ }))).toBeUndefined();
    expect(
      publishedArtifact(publish({}, { title: 'x', url: 'http://claude.ai/artifact/x' })),
    ).toBeUndefined();
    expect(
      publishedArtifact(publish({}, { title: 'x', url: 'javascript:alert(1)' })),
    ).toBeUndefined();
    expect(publishedArtifact(publish({ tool_response: 'not a list' }))).toBeUndefined();
    expect(
      publishedArtifact(publish({ tool_response: [{ type: 'text', text: '{not json' }] })),
    ).toBeUndefined();
    expect(publishedArtifact(publish({ tool_response: [] }))).toBeUndefined();
    // A failed call (the trial's unwatch): no answer at all.
    expect(
      publishedArtifact({
        ...publish(),
        hook_event_name: 'PostToolUseFailure',
        tool_response: undefined,
      }),
    ).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';

import { editedPath } from './edits';
import type { HookPayload } from './state';

const pre = (tool_name: string, tool_input: unknown, event = 'PreToolUse'): HookPayload => ({
  hook_event_name: event,
  session_id: 'c-1',
  tool_name,
  tool_input,
});

describe('editedPath (sprint 5.12)', () => {
  it('reads the absolute path of Edit, Write and NotebookEdit at PreToolUse', () => {
    expect(
      editedPath(pre('Edit', { file_path: '/w/src/a.ts', old_string: 'a', new_string: 'b' })),
    ).toBe('/w/src/a.ts');
    expect(editedPath(pre('Write', { file_path: '/w/b.md', content: '' }))).toBe('/w/b.md');
    expect(editedPath(pre('NotebookEdit', { notebook_path: '/w/n.ipynb', new_source: '' }))).toBe(
      '/w/n.ipynb',
    );
  });

  it('names nothing for another tool, another hook, a relative path or a missing input', () => {
    expect(editedPath(pre('Read', { file_path: '/w/a.ts' }))).toBeUndefined();
    expect(editedPath(pre('Bash', { command: "sed -i '' s/a/b/ a.ts" }))).toBeUndefined();
    expect(editedPath(pre('Edit', { file_path: '/w/a.ts' }, 'PostToolUse'))).toBeUndefined();
    expect(editedPath(pre('Edit', { file_path: 'a.ts' }))).toBeUndefined();
    expect(editedPath(pre('NotebookEdit', { file_path: '/w/n.ipynb' }))).toBeUndefined();
    expect(editedPath(pre('Edit', undefined))).toBeUndefined();
    expect(editedPath(pre('toString', { file_path: '/w/a.ts' }))).toBeUndefined();
  });
});

import { ESLint, type Linter } from 'eslint';
import { parser } from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

/** ADR 0004's boundary is a lint rule; these check it catches what it should and only that. */
describe('adapter boundary lint rule', () => {
  const eslint = new ESLint({ cwd: process.cwd() });

  async function restricted(filePath: string, source: string): Promise<boolean> {
    const config = (await eslint.calculateConfigForFile(filePath)) as
      { rules?: Partial<Linter.RulesRecord> } | undefined;
    // Lint only with the boundary rule: type-aware rules need a real file in a tsconfig.
    const linter = new ESLint({
      cwd: process.cwd(),
      overrideConfigFile: true,
      overrideConfig: {
        files: ['**/*.ts'],
        languageOptions: { parser },
        rules: { 'no-restricted-imports': config?.rules?.['no-restricted-imports'] ?? 'off' },
      },
    });
    const [result] = await linter.lintText(source, { filePath });
    return (result?.messages ?? []).some((m) => m.ruleId === 'no-restricted-imports');
  }

  it("refuses an adapter's own folder outside src/main/agents/", async () => {
    expect(
      await restricted('src/main/x.ts', "import { claudeArgs } from './agents/claude/hooks';"),
    ).toBe(true);
    expect(
      await restricted('src/main/x.ts', "import { createClaudeAdapter } from './agents/claude';"),
    ).toBe(true);
    expect(
      await restricted(
        'src/renderer/src/x.ts',
        "import type { X } from '../../main/agents/claude/state';",
      ),
    ).toBe(true);
  });

  it('allows the agents index and the interface, and anything inside src/main/agents/', async () => {
    expect(await restricted('src/main/x.ts', "import { defaultAdapter } from './agents';")).toBe(
      false,
    );
    expect(
      await restricted('src/main/x.ts', "import type { AgentState } from './agents/adapter';"),
    ).toBe(false);
    expect(
      await restricted('src/main/agents/x.ts', "import { createClaudeAdapter } from './claude';"),
    ).toBe(false);
  });
});

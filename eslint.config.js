import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['node_modules/', 'dist/', 'out/', 'coverage/'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.js'],
          defaultProject: 'tsconfig.node.json',
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // ADR 0004: agent-specific code stays behind the adapter. Outside `src/main/agents/`, import `agents` (its
    // index) or `agents/adapter`, never an adapter's own folder. Tests of shared plumbing may use a real adapter.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/main/agents/**', 'src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)agents/(?!index$|adapter$)[^/]+',
              message:
                "Import from 'agents' (ADR 0004): agent-specific code stays behind the adapter.",
            },
          ],
        },
      ],
    },
  },
  {
    // T4-68, the class e2e-budget: a spec types into a session with `typeLine`, clicks an ask's buttons with
    // `clickSoon` and polls with `poll` (`e2e/app.ts`). Its own `type` closure clicked the row and the terminal before
    // every line, a bare click on a button still being drawn is looked for again only every 500 ms after its first
    // 270 ms, and `expect.poll` every second after its first 850 ms (T4-51, T4-57): together they took tests past the
    // 8 s budget at 4 workers.
    files: ['e2e/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'VariableDeclarator[id.name="type"] > :function:has(CallExpression[callee.property.name="click"])',
          message:
            "Type into a session with typeLine from e2e/app.ts (T4-68): a spec's own `type` clicks twice per line.",
        },
        {
          selector:
            'FunctionDeclaration[id.name="type"]:has(CallExpression[callee.property.name="click"])',
          message:
            "Type into a session with typeLine from e2e/app.ts (T4-68): a spec's own `type` clicks twice per line.",
        },
        {
          selector:
            'CallExpression[callee.property.name="click"][callee.object.callee.property.name=/^(getBy|locator)/][callee.object.callee.object.name=/^asks?$/]',
          message:
            "Click an ask's button with clickSoon from e2e/app.ts (T4-68): it is still being drawn, and a bare click looks again only every 500 ms.",
        },
        {
          selector:
            'CallExpression[callee.property.name="click"][callee.object.callee.property.name=/^(getBy|locator)/][callee.object.callee.object.property.name=/^asks?$/]',
          message:
            "Click an ask's button with clickSoon from e2e/app.ts (T4-68): it is still being drawn, and a bare click looks again only every 500 ms.",
        },
        {
          selector: 'CallExpression[callee.object.name="expect"][callee.property.name="poll"]',
          message:
            'Poll with poll from e2e/app.ts (T4-68): expect.poll looks only every second after its first 850 ms.',
        },
        {
          selector:
            'CallExpression[callee.property.name="click"][callee.object.name=/^(confirm|decline|deliver)/i]',
          message:
            "Click an ask's button with clickSoon from e2e/app.ts (T4-68): it is still being drawn, and a bare click looks again only every 500 ms.",
        },
      ],
    },
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    extends: [reactHooks.configs.flat.recommended],
  },
);

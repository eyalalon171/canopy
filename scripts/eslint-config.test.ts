import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { Linter } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * T4-68, the class e2e-budget: the lint that keeps the specs on `e2e/app.ts`' helpers, run on samples so a change to
 * its selectors can't leave it matching nothing. Only the specs' own block of `eslint.config.js` runs, with no types.
 */
const CONFIG = join(import.meta.dirname, '..', 'eslint.config.js');

let rules: NonNullable<Linter.Config['rules']> = {};

beforeAll(async () => {
  const blocks = ((await import(pathToFileURL(CONFIG).href)) as { default: Linter.Config[] })
    .default;
  const specs = blocks.find((b) => b.files?.includes('e2e/**/*.spec.ts'));
  rules = specs?.rules ?? {};
});

/** The lint's messages on `code`, as a spec. */
function lint(code: string): string[] {
  return new Linter()
    .verify(code, { languageOptions: { ecmaVersion: 'latest', sourceType: 'module' }, rules })
    .map((m) => m.message);
}

const TYPE_LINE = /^Type into a session with typeLine/;
const CLICK_SOON = /^Click an ask's button with clickSoon/;

describe("the specs' lint (T4-68)", () => {
  it("flags a spec's own type that clicks, as a closure or a function", () => {
    expect(
      lint(`const type = async (key, line) => {
        await session(key).click();
        await pane(key).click();
        await page.keyboard.type(line);
      };`),
    ).toEqual([expect.stringMatching(TYPE_LINE)]);
    expect(
      lint(`async function type(page, key, line) {
        await terminal(page, key).click();
        await page.keyboard.type(line);
      }`),
    ).toEqual([expect.stringMatching(TYPE_LINE)]);
  });

  it('lets a type that hands each line to typeLine through', () => {
    expect(lint('const type = (key, line) => typeLine(page, key, line);')).toEqual([]);
  });

  it("flags a bare click on an ask's button, however the ask is named", () => {
    for (const code of [
      "await asks.getByRole('button', { name: 'Confirm' }).click();",
      "await ask.getByRole('button', { name: 'Decline' }).click();",
      "await d.asks.getByRole('button', { name: /^Confirm/ }).click();",
      "await asks.locator('.ask-confirm').click();",
      'await confirm.click();',
    ]) {
      expect(lint(code), code).toEqual([expect.stringMatching(CLICK_SOON)]);
    }
  });

  it('flags expect.poll, and lets poll through', () => {
    expect(lint('await expect.poll(() => rows().length).toBe(3);')).toEqual([
      expect.stringMatching(/^Poll with poll from e2e\/app.ts/),
    ]);
    expect(lint('await poll(() => rows().length).toBe(3);')).toEqual([]);
  });

  it('lets clickSoon and any other click through', () => {
    expect(lint("await clickSoon(asks.getByRole('button', { name: 'Confirm' }));")).toEqual([]);
    expect(lint("await page.getByRole('button', { name: 'Plans' }).click();")).toEqual([]);
  });
});

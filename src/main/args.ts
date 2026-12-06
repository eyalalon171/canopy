/**
 * Splits a line of arguments typed in Settings (sprint 2.4): extra flags for the agent, or a custom editor command.
 * The result is passed to a program directly, never through a shell, so nothing here is expanded: no variables, no
 * globs, no `~`. Quotes group words (`'…'` takes everything literally, `"…"` allows `\"` and `\\`), and a backslash
 * outside quotes escapes the next character.
 */
export type SplitResult =
  | { readonly kind: 'ok'; readonly args: readonly string[] }
  | { readonly kind: 'error'; readonly reason: string };

export function splitArgs(text: string): SplitResult {
  const args: string[] = [];
  let current = '';
  let inWord = false;
  let quote: "'" | '"' | undefined;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (quote === "'") {
      if (c === "'") quote = undefined;
      else current += c;
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = undefined;
      else if (c === '\\' && (text.charAt(i + 1) === '"' || text.charAt(i + 1) === '\\')) {
        current += text.charAt(i + 1);
        i++;
      } else current += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      inWord = true;
    } else if (c === '\\') {
      if (i + 1 >= text.length) return { kind: 'error', reason: 'It ends with a lone backslash.' };
      current += text.charAt(i + 1);
      inWord = true;
      i++;
    } else if (/\s/.test(c)) {
      if (inWord) args.push(current);
      current = '';
      inWord = false;
    } else {
      current += c;
      inWord = true;
    }
  }
  if (quote !== undefined) return { kind: 'error', reason: `A ${quote} quote isn't closed.` };
  if (inWord) args.push(current);
  if (args.some((arg) => arg.includes('\0')))
    return { kind: 'error', reason: 'It contains a NUL character.' };
  return { kind: 'ok', args };
}

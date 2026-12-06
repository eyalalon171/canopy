import { describe, expect, it } from 'vitest';

import { splitArgs } from './args';

const ok = (text: string) => {
  const result = splitArgs(text);
  if (result.kind !== 'ok') throw new Error(result.reason);
  return result.args;
};

describe('splitArgs', () => {
  it('splits on any whitespace and ignores runs of it', () => {
    expect(ok('  --model   sonnet\t--verbose ')).toEqual(['--model', 'sonnet', '--verbose']);
    expect(ok('')).toEqual([]);
  });

  it('groups quoted words, single quotes literally', () => {
    expect(ok(`--append-system-prompt "be brief, please" --x 'a "b" \\c'`)).toEqual([
      '--append-system-prompt',
      'be brief, please',
      '--x',
      'a "b" \\c',
    ]);
  });

  it('keeps an empty quoted argument', () => {
    expect(ok(`--tools ""`)).toEqual(['--tools', '']);
  });

  it('handles escapes inside double quotes and outside quotes', () => {
    expect(ok(`"say \\"hi\\"" a\\ b`)).toEqual(['say "hi"', 'a b']);
  });

  it('expands nothing: no variables, globs or home', () => {
    expect(ok('$HOME ~/x *.ts')).toEqual(['$HOME', '~/x', '*.ts']);
  });

  it('refuses an unclosed quote or a lone backslash', () => {
    expect(splitArgs(`--x "open`)).toEqual({ kind: 'error', reason: 'A " quote isn\'t closed.' });
    expect(splitArgs('--x \\')).toEqual({
      kind: 'error',
      reason: 'It ends with a lone backslash.',
    });
  });
});

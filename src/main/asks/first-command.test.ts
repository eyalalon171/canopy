import { describe, expect, it } from 'vitest';

import {
  firstCommandMessage,
  firstCommandNotice,
  FirstCommands,
  type FirstCommandWorld,
} from './first-command';
import { TYPE_PIECE_CHARS, typePrompt } from '../agents/claude/typing'; // T5-143
import { PROMPT_MAX_BYTES, promptProblem } from './start-session'; // T5-143

function world() {
  const typed: [string, string][] = [];
  const launched: [string, string | undefined][] = [];
  const ready = new Map<string, (ok: boolean) => void>();
  const gone = new Set<string>();
  const w: FirstCommandWorld = {
    launch: (id, prompt) => {
      if (gone.has(id)) return false;
      launched.push([id, prompt]);
      return true;
    },
    whenReady: (id) =>
      new Promise((resolve) => {
        ready.set(id, resolve);
      }),
    typeInto: (id, text) => {
      if (gone.has(id)) return Promise.resolve(false);
      typed.push([id, text]);
      return Promise.resolve(true);
    },
  };
  return { w, typed, launched, ready: (id: string, ok = true) => ready.get(id)?.(ok), gone };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('FirstCommands (sprint 5.17, P4; sprint 5.21)', () => {
  it('launches the held session with the prompt only after its setup script ends with 0, typing nothing', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    commands.setupRuns('s1');
    expect(commands.waitsOnSetup('s1')).toBe(true);
    const outcome = commands.send('s1', '/sprint-start 5.17');
    await tick();
    expect(t.launched).toEqual([]);
    commands.setupEnded('s1', 0);
    expect(await outcome).toEqual({ kind: 'sent' });
    expect(t.launched).toEqual([['s1', '/sprint-start 5.17']]);
    expect(t.typed).toEqual([]);
    expect(commands.waitsOnSetup('s1')).toBe(false);
  });

  it('launches with no prompt and types it unsent when the setup script fails or could not start (P3)', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    commands.setupRuns('a');
    commands.setupRuns('b');
    const a = commands.send('a', 'go a');
    const b = commands.send('b', 'go b');
    commands.setupEnded('a', 1);
    commands.setupEnded('b', undefined);
    await tick();
    expect(t.launched).toEqual([
      ['a', undefined],
      ['b', undefined],
    ]);
    expect(t.typed).toEqual([]);
    t.ready('a');
    t.ready('b');
    expect(await a).toEqual({ kind: 'setup-failed', exitCode: 1 });
    expect(await b).toEqual({ kind: 'setup-failed', exitCode: undefined });
    expect(t.typed).toEqual([
      ['a', 'go a'],
      ['b', 'go b'],
    ]);
  });

  it('launches and types nothing when the session ends during setup (P4)', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    commands.setupRuns('b');
    const during = commands.send('b', 'y');
    commands.sessionEnded('b');
    expect(await during).toEqual({ kind: 'ended' });
    expect(t.launched).toEqual([]);
    expect(t.typed).toEqual([]);
  });

  it('answers ended when the session is gone at its launch, or goes before it is ready or while typed', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    for (const id of ['gone', 'unready', 'typing']) commands.setupRuns(id);
    t.gone.add('gone');
    const gone = commands.send('gone', 'x');
    commands.setupEnded('gone', 0);
    expect(await gone).toEqual({ kind: 'ended' });
    const unready = commands.send('unready', 'x');
    commands.setupEnded('unready', 2);
    await tick();
    t.ready('unready', false);
    expect(await unready).toEqual({ kind: 'ended' });
    const typing = commands.send('typing', 'x');
    commands.setupEnded('typing', 2);
    await tick();
    t.gone.add('typing');
    t.ready('typing');
    expect(await typing).toEqual({ kind: 'ended' });
    expect(t.typed).toEqual([]);
  });
});

describe('FirstCommands: a skipped setup (T5-63)', () => {
  it('launches with no prompt and types it unsent when the user skipped the setup script', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    commands.setupRuns('s');
    const outcome = commands.send('s', 'go');
    commands.setupSkipped('s');
    await tick();
    expect(t.launched).toEqual([['s', undefined]]);
    t.ready('s');
    expect(await outcome).toEqual({ kind: 'setup-skipped' });
    expect(t.typed).toEqual([['s', 'go']]);
    expect(
      firstCommandNotice({ kind: 'setup-skipped' }, { name: 'app-5.2', folder: '/repos/app-5.2' }),
    ).toBe(
      'app-5.2 had its setup script skipped by the user in `/repos/app-5.2`; its first command was typed, not sent.',
    );
  });
});

// T5-143 (the class `typed-prompt`): a failed or skipped setup types the first command on purpose, for the user to send
// once they fixed the worktree. Pinned here with the adapter's own typing, as main wires it; e1's `prompt-typed` reads
// the same typing in a real `claude`'s input box.
describe('FirstCommands: the typed path, with the adapter’s typing (T5-143)', () => {
  /** The longest first command an ask takes: one line of 8 KiB. */
  const longest =
    'word '.repeat(Math.ceil(PROMPT_MAX_BYTES / 5)).slice(0, PROMPT_MAX_BYTES - 3) + 'end';

  function typedWorld() {
    const written: [string, string][] = [];
    const launched: [string, string | undefined][] = [];
    const w: FirstCommandWorld = {
      launch: (id, prompt) => {
        launched.push([id, prompt]);
        return true;
      },
      whenReady: () => Promise.resolve(true),
      typeInto: (id, text) =>
        typePrompt(
          (data) => {
            written.push([id, data]);
            return true;
          },
          text,
          { wait: () => Promise.resolve() },
        ),
    };
    return { w, written, launched };
  }

  it('takes the longest prompt an ask allows, which is one line', () => {
    expect(Buffer.byteLength(longest)).toBe(PROMPT_MAX_BYTES);
    expect(promptProblem(longest)).toBeUndefined();
  });

  it('types it in pieces of at most 128 characters, whole, with no Enter or line break, after a failed or skipped setup', async () => {
    for (const end of ['failed', 'skipped'] as const) {
      const t = typedWorld();
      const commands = new FirstCommands(t.w);
      commands.setupRuns('s');
      const outcome = commands.send('s', longest);
      if (end === 'failed') commands.setupEnded('s', 1);
      else commands.setupSkipped('s');
      expect((await outcome).kind).toBe(end === 'failed' ? 'setup-failed' : 'setup-skipped');
      expect(t.launched).toEqual([['s', undefined]]);
      const pieces = t.written.map(([, data]) => data);
      expect(pieces).toHaveLength(Math.ceil(PROMPT_MAX_BYTES / TYPE_PIECE_CHARS));
      expect(pieces.every((p) => p.length <= TYPE_PIECE_CHARS)).toBe(true);
      expect(pieces.join('')).toBe(longest);
      expect(pieces.some((p) => /[\r\n]/.test(p))).toBe(false);
    }
  });

  it('types nothing when the setup passed: the prompt is the launch’s own', async () => {
    const t = typedWorld();
    const commands = new FirstCommands(t.w);
    commands.setupRuns('s');
    const outcome = commands.send('s', longest);
    commands.setupEnded('s', 0);
    expect(await outcome).toEqual({ kind: 'sent' });
    expect(t.launched).toEqual([['s', longest]]);
    expect(t.written).toEqual([]);
  });
});

describe('firstCommandNotice (sprint 5.17, P4a)', () => {
  const session = { name: 'app-5.2', folder: '/repos/app-5.2' };

  it('says nothing for a sent command', () => {
    expect(firstCommandNotice({ kind: 'sent' }, session)).toBeUndefined();
  });

  it('names the session, its folder and how setup ended', () => {
    expect(firstCommandNotice({ kind: 'setup-failed', exitCode: 1 }, session)).toBe(
      'app-5.2 had its setup script fail with exit code 1 in `/repos/app-5.2`; its first command was typed, not sent.',
    );
    expect(firstCommandNotice({ kind: 'setup-failed', exitCode: undefined }, session)).toBe(
      'app-5.2 couldn’t start its setup script in `/repos/app-5.2`; its first command was typed, not sent.',
    );
    expect(firstCommandNotice({ kind: 'ended' }, session)).toBe(
      'app-5.2 (`/repos/app-5.2`) ended before its first command was sent.',
    );
  });

  it('names the asker when the lead gets it', () => {
    expect(firstCommandNotice({ kind: 'ended' }, session, 'planner')).toBe(
      "For planner's ask: app-5.2 (`/repos/app-5.2`) ended before its first command was sent.",
    );
  });
});

describe('firstCommandMessage (sprint 5.17, P4a)', () => {
  const session = { name: 'app-5.2', folder: '/f' };
  const nameOf = (id: string) => ({ s1: 'Session 1', lead: 'Lead' })[id] ?? id;
  const failed = { kind: 'setup-failed', exitCode: 1 } as const;

  it('goes to the asker when the repo has no lead', () => {
    expect(
      firstCommandMessage(failed, session, { askedBy: 's1', lead: undefined, nameOf }),
    ).toEqual({
      to: 's1',
      text: 'app-5.2 had its setup script fail with exit code 1 in `/f`; its first command was typed, not sent.',
    });
  });

  it('goes to the lead instead, naming the asker; the lead that asked gets it plain', () => {
    expect(firstCommandMessage(failed, session, { askedBy: 's1', lead: 'lead', nameOf })).toEqual({
      to: 'lead',
      text: "For Session 1's ask: app-5.2 had its setup script fail with exit code 1 in `/f`; its first command was typed, not sent.",
    });
    expect(
      firstCommandMessage({ kind: 'ended' }, session, { askedBy: 'lead', lead: 'lead', nameOf }),
    ).toEqual({ to: 'lead', text: 'app-5.2 (`/f`) ended before its first command was sent.' });
  });

  it('sends nothing when the command was sent', () => {
    expect(
      firstCommandMessage({ kind: 'sent' }, session, { askedBy: 's1', lead: 'lead', nameOf }),
    ).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';

import {
  firstCommandMessage,
  firstCommandNotice,
  FirstCommands,
  type FirstCommandWorld,
} from './first-command';

function world() {
  const typed: [string, string, boolean][] = [];
  const ready = new Map<string, (ok: boolean) => void>();
  const gone = new Set<string>();
  const w: FirstCommandWorld = {
    whenReady: (id) =>
      new Promise((resolve) => {
        ready.set(id, resolve);
      }),
    typeInto: (id, text, send) => {
      if (gone.has(id)) return Promise.resolve(false);
      typed.push([id, text, send]);
      return Promise.resolve(true);
    },
  };
  return { w, typed, ready: (id: string, ok = true) => ready.get(id)?.(ok), gone };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('FirstCommands (sprint 5.17, P4)', () => {
  it('sends the prompt as soon as the session is ready when no setup runs', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    const outcome = commands.send('s1', '/sprint-start 5.17');
    await tick();
    expect(t.typed).toEqual([]);
    t.ready('s1');
    expect(await outcome).toEqual({ kind: 'sent' });
    expect(t.typed).toEqual([['s1', '/sprint-start 5.17', true]]);
  });

  it('waits for the setup script, and sends only after its exit 0', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    commands.setupRuns('s1');
    expect(commands.waitsOnSetup('s1')).toBe(true);
    const outcome = commands.send('s1', 'go');
    t.ready('s1');
    await tick();
    expect(t.typed).toEqual([]);
    commands.setupEnded('s1', 0);
    expect(await outcome).toEqual({ kind: 'sent' });
    expect(t.typed).toEqual([['s1', 'go', true]]);
    expect(commands.waitsOnSetup('s1')).toBe(false);
  });

  it('types without sending when the setup script fails or could not start', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    commands.setupRuns('a');
    commands.setupRuns('b');
    const a = commands.send('a', 'go a');
    const b = commands.send('b', 'go b');
    commands.setupEnded('a', 1);
    commands.setupEnded('b', undefined);
    t.ready('a');
    t.ready('b');
    expect(await a).toEqual({ kind: 'setup-failed', exitCode: 1 });
    expect(await b).toEqual({ kind: 'setup-failed', exitCode: undefined });
    expect(t.typed).toEqual([
      ['a', 'go a', false],
      ['b', 'go b', false],
    ]);
  });

  it('types nothing when the session ends first, before ready or during setup', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    const before = commands.send('a', 'x');
    t.ready('a', false);
    commands.setupRuns('b');
    const during = commands.send('b', 'y');
    t.ready('b');
    commands.sessionEnded('b');
    expect(await before).toEqual({ kind: 'ended' });
    expect(await during).toEqual({ kind: 'ended' });
    expect(t.typed).toEqual([]);
  });

  it('answers ended when the session goes while the prompt is typed', async () => {
    const t = world();
    const commands = new FirstCommands(t.w);
    const outcome = commands.send('a', 'x');
    t.gone.add('a');
    t.ready('a');
    expect(await outcome).toEqual({ kind: 'ended' });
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

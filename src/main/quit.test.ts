import { describe, expect, it } from 'vitest';

import { OWN_EXIT, QUIT_CAUSE, markQuit, quitQuestion, takeCause, withUnsaved } from './quit';

describe('quitQuestion', () => {
  it('asks nothing when nothing would be interrupted', () => {
    expect(quitQuestion(0, 0)).toBeUndefined();
  });

  it('names busy sessions, as before shells existed', () => {
    expect(quitQuestion(1, 0)?.message).toBe('1 session is still running. Quit and end it?');
    expect(quitQuestion(2, 0)?.message).toBe('2 sessions are still running. Quit and end them?');
  });

  it('names shells running a command, with no reopen note when no session is busy', () => {
    expect(quitQuestion(0, 1)).toEqual({
      message: 'A command is still running in a shell. Quit and end it?',
    });
    expect(quitQuestion(0, 3)?.message).toBe(
      'Commands are still running in 3 shells. Quit and end them?',
    );
  });

  it('names both', () => {
    expect(quitQuestion(1, 1)).toEqual({
      message: '1 session is still running, and a command in 1 shell. Quit and end them?',
      detail: 'You can reopen the session the next time you open Canopy.',
    });
    expect(quitQuestion(2, 2)?.message).toBe(
      '2 sessions are still running, and commands in 2 shells. Quit and end them?',
    );
  });
});

describe('withUnsaved', () => {
  it('asks about unsaved files even when nothing runs', () => {
    expect(withUnsaved(undefined, [])).toBeUndefined();
    expect(withUnsaved(undefined, ['a.ts'])).toEqual({
      message: '“a.ts” has unsaved changes. Quit and lose them?',
    });
    expect(withUnsaved(undefined, ['a.ts', 'b.md'])).toEqual({
      message: '2 files have unsaved changes. Quit and lose them?',
      detail: 'a.ts, b.md',
    });
  });

  it('adds them to a question about running sessions', () => {
    expect(withUnsaved(quitQuestion(1, 0), ['a.ts'])).toEqual({
      message: '1 session is still running. Quit and end it?',
      detail:
        'Unsaved changes to “a.ts” are lost. You can reopen the session the next time you open Canopy.',
    });
  });
});

describe('markQuit and takeCause (T5-127)', () => {
  it("logs a quit's ends as Canopy's, keeping a Stop already under way, and a session's own exit as its own", () => {
    const causes = new Map([['stopping', "the user's Stop"]]);
    markQuit(causes, ['a', 'b', 'stopping']);
    expect(takeCause(causes, 'a')).toBe(QUIT_CAUSE);
    expect(takeCause(causes, 'b')).toBe('Canopy quit');
    expect(takeCause(causes, 'stopping')).toBe("the user's Stop");
    // Taken once: a later exit of the same id, or one never marked, is its process's own.
    expect(takeCause(causes, 'a')).toBe(OWN_EXIT);
    expect(takeCause(causes, 'other')).toBe('its process ended');
    expect(causes.size).toBe(0);
  });
});

/** T5-119: the sidebar's *Stop* sets its reason before the stop, so the exit it causes logs it, and takes it back on a failure. */
import { describe, expect, it } from 'vitest';

import { stopAsked, type StopSteps } from './stop-session';

/** A session whose exit is logged while the stop runs, as a process that ends at once is. */
function setup(over: Partial<StopSteps> = {}) {
  const steps: string[] = [];
  let reason: string | undefined;
  let running = true;
  const logged: string[] = [];
  const all: StopSteps = {
    running: () => running,
    ask: () => {
      steps.push('ask');
      return Promise.resolve(true);
    },
    mark: () => {
      steps.push('mark');
      reason = "the user's Stop";
    },
    unmark: () => {
      steps.push('unmark');
      reason = undefined;
    },
    stop: () => {
      steps.push('stop');
      // The exit handler reads the reason as the process ends, before the stop's promise settles.
      running = false;
      logged.push(`Session ended: ${reason ?? 'its process ended'}`);
      reason = undefined;
      return Promise.resolve();
    },
    ...over,
  };
  return {
    all,
    steps,
    logged,
    reason: () => reason,
    end: () => {
      running = false;
    },
  };
}

describe('stopAsked (T5-119)', () => {
  it('sets the reason on End Session, before the stop, so the exit logs the user’s Stop', async () => {
    const s = setup();
    await expect(stopAsked(s.all)).resolves.toBe(true);
    expect(s.steps).toEqual(['ask', 'mark', 'stop']);
    expect(s.logged).toEqual(["Session ended: the user's Stop"]);
    expect(s.reason()).toBeUndefined();
  });

  it('takes the reason back when the stop fails, so a later end isn’t read as the user’s', async () => {
    const s = setup({
      stop: () => Promise.reject(new Error('kill failed')),
    });
    await expect(stopAsked(s.all)).resolves.toBe(false);
    expect(s.steps).toEqual(['ask', 'mark', 'unmark']);
    expect(s.reason()).toBeUndefined();
  });

  it('sets nothing on Cancel, nor when the session ended while the dialog showed', async () => {
    const cancel = setup({ ask: () => Promise.resolve(false) });
    await expect(stopAsked(cancel.all)).resolves.toBe(false);
    expect(cancel.reason()).toBeUndefined();

    const s = setup();
    const ask = s.all.ask;
    s.all = {
      ...s.all,
      ask: async () => {
        const yes = await ask();
        s.end();
        return yes;
      },
    };
    await expect(stopAsked(s.all)).resolves.toBe(false);
    expect(s.steps).toEqual(['ask']);
    expect(s.reason()).toBeUndefined();
  });
});

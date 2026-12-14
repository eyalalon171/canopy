import { describe, expect, it } from 'vitest';

import {
  addDays,
  CONVERSATION_KEEP_MS,
  dayOf,
  emptyUsage,
  isUsageFile,
  summarize,
  UsageLedger,
  type UsageFile,
} from './usage-ledger';

/** Local times, so the tests hold in any time zone. */
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;
const REPO = '/repos/weather';

function ledger(data: UsageFile = emptyUsage()) {
  const l = new UsageLedger(data);
  return { l, data };
}

const cost = (data: UsageFile, id: string, day: string) =>
  data.sessions[id]?.days[day]?.costUsd ?? 0;

describe('spend: each report adds its increase, per conversation (the sprint 2.8 trial)', () => {
  const start = at(6, 10);

  it('adds the increases of one conversation, and nothing for a repeated report', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, start);
    for (const c of [0, 0, 0.000123, 0.00396, 0.00396, 0.00716]) l.cost('s1', 'c1', c, start);
    expect(cost(data, 's1', '2026-12-06')).toBeCloseTo(0.00716, 8);
  });

  it('/compact keeps counting: its own cost is added', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, start);
    for (const c of [0, 0.00331, 0.00331, 0.00613]) l.cost('s1', 'y', c, start);
    expect(cost(data, 's1', '2026-12-06')).toBeCloseTo(0.00613, 8);
  });

  it("/resume to a cheaper conversation adds nothing for the drop, then counts that one's increases", () => {
    const { l, data } = ledger();
    l.started('a', REPO, start);
    l.cost('a', 'x', 0, start);
    l.cost('a', 'x', 0.00396, start);
    l.ended('a', start);
    l.started('b', REPO, start);
    l.cost('b', 'y', 0, start);
    l.cost('b', 'y', 0.00613, start);
    // `/resume x` inside b: the counter drops to x's own total, as x last reported it.
    l.cost('b', 'x', 0.00396, start);
    l.cost('b', 'x', 0.005, start);
    expect(cost(data, 'b', '2026-12-06')).toBeCloseTo(0.00613 + (0.005 - 0.00396), 8);
  });

  it('/resume to a dearer conversation adds nothing for the jump', () => {
    const { l, data } = ledger();
    l.started('a', REPO, start);
    l.cost('a', 'x', 0, start);
    l.cost('a', 'x', 2.5, start);
    l.ended('a', start);
    l.started('b', REPO, start);
    l.cost('b', 'y', 0.1, start);
    l.cost('b', 'x', 2.5, start);
    expect(cost(data, 'b', '2026-12-06')).toBe(0);
  });

  it('/clear starts at 0 under a new conversation, and counts from there', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, start);
    l.cost('s1', 'x', 0.2, start);
    l.cost('s1', 'z', 0, start);
    l.cost('s1', 'z', 0.0034, start);
    expect(cost(data, 's1', '2026-12-06')).toBeCloseTo(0.0034, 8);
  });

  it('a reopen (--resume) adds only what the conversation gained since, a lost last report included', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, start);
    l.cost('s1', 'c1', 0, start);
    l.cost('s1', 'c1', 0.000123, start);
    // Its last report ($0.0033) never arrived before it exited.
    l.ended('s1', start);
    l.started('s1', REPO, at(7, 9));
    l.cost('s1', 'c1', 0.00334, at(7, 9));
    l.cost('s1', 'c1', 0.0042, at(7, 9));
    expect(cost(data, 's1', '2026-12-06')).toBeCloseTo(0.000123, 8);
    expect(cost(data, 's1', '2026-12-07')).toBeCloseTo(0.0042 - 0.000123, 8);
  });

  it("a conversation it never saw starts from its first report: spend from before Canopy isn't counted", () => {
    const { l, data } = ledger();
    l.started('s1', REPO, start);
    l.cost('s1', 'old', 7.5, start);
    l.cost('s1', 'old', 7.75, start);
    expect(cost(data, 's1', '2026-12-06')).toBeCloseTo(0.25, 8);
  });

  it('remembers conversations across a restart, through the saved file', () => {
    const first = ledger();
    first.l.started('s1', REPO, start);
    first.l.cost('s1', 'c1', 0, start);
    first.l.cost('s1', 'c1', 1, start);
    const saved = JSON.parse(JSON.stringify(first.l.taken(start))) as UsageFile;
    expect(isUsageFile(saved)).toBe(true);
    const second = ledger(saved);
    second.l.started('s1', REPO, start + HOUR);
    second.l.cost('s1', 'c1', 1, start + HOUR);
    second.l.cost('s1', 'c1', 1.5, start + HOUR);
    expect(cost(second.data, 's1', '2026-12-06')).toBeCloseTo(1.5, 8);
  });

  it('forgets a conversation not reported for half a year', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, start);
    l.cost('s1', 'c1', 1, start);
    l.taken(start + CONVERSATION_KEEP_MS + 1);
    expect(data.conversations).toEqual({});
  });

  it('ignores a report for a session it never saw start, and a cost that is not a number', () => {
    const { l, data } = ledger();
    l.cost('nobody', 'c1', 1, start);
    l.started('s1', REPO, start);
    l.cost('s1', 'c1', Number.NaN, start);
    expect(data.sessions['nobody']).toBeUndefined();
    expect(data.conversations).toEqual({});
  });
});

describe('time: per light, per local day', () => {
  it('counts each state in its light; finished and idle are both idle', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, at(6, 10));
    l.state('s1', 'working', at(6, 10, 5));
    l.state('s1', 'needs_you', at(6, 10, 25));
    l.state('s1', 'working', at(6, 10, 27));
    l.state('s1', 'background', at(6, 10, 40));
    l.state('s1', 'turn_ended', at(6, 10, 50));
    l.state('s1', 'idle', at(6, 11));
    l.ended('s1', at(6, 11, 30));
    expect(data.sessions['s1']?.days['2026-12-06']).toEqual({
      costUsd: 0,
      working: 33 * MIN,
      needs_you: 2 * MIN,
      background: 10 * MIN,
      idle: 5 * MIN + 10 * MIN + 30 * MIN,
    });
  });

  it('splits at local midnight', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, at(6, 23));
    l.state('s1', 'working', at(6, 23, 30));
    l.state('s1', 'turn_ended', at(7, 0, 45));
    l.ended('s1', at(7, 1));
    expect(data.sessions['s1']?.days['2026-12-06']?.working).toBe(30 * MIN);
    expect(data.sessions['s1']?.days['2026-12-07']?.working).toBe(45 * MIN);
    expect(data.sessions['s1']?.days['2026-12-07']?.idle).toBe(15 * MIN);
  });

  it('counts nothing once a session exited, nor after it ended', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, at(6, 10));
    l.state('s1', 'exited', at(6, 10, 10));
    l.settle(at(6, 12));
    l.ended('s1', at(6, 13));
    l.settle(at(6, 14));
    expect(data.sessions['s1']?.days['2026-12-06']?.idle).toBe(10 * MIN);
    expect(data.sessions['s1']?.days['2026-12-06']?.working).toBe(0);
  });

  it('counts nothing while the machine sleeps', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, at(6, 10));
    l.state('s1', 'working', at(6, 10));
    l.pause(at(6, 10, 20));
    l.resume(at(6, 18));
    l.state('s1', 'turn_ended', at(6, 18, 5));
    l.ended('s1', at(6, 18, 5));
    expect(data.sessions['s1']?.days['2026-12-06']?.working).toBe(25 * MIN);
  });

  it('keeps the first label, as sessions.json does', () => {
    const { l, data } = ledger();
    l.started('s1', REPO, at(6, 10));
    l.labelled('s1', 'Add a --units flag');
    l.labelled('s1', 'later prompt');
    expect(data.sessions['s1']?.label).toBe('Add a --units flag');
  });
});

describe('summarize', () => {
  function sample(): UsageFile {
    const data = emptyUsage();
    data.sessions['s1'] = {
      repoPath: '/repos/a',
      label: 'one',
      days: {
        '2026-12-01': { costUsd: 1, working: HOUR, background: 0, needs_you: 0, idle: HOUR },
        '2026-12-06': { costUsd: 2, working: HOUR, background: 0, needs_you: MIN, idle: 0 },
      },
    };
    data.sessions['s2'] = {
      repoPath: '/repos/b',
      days: {
        '2026-11-01': { costUsd: 5, working: HOUR, background: 0, needs_you: 0, idle: 0 },
        '2026-12-05': { costUsd: 0.5, working: 0, background: MIN, needs_you: 0, idle: 0 },
      },
    };
    data.sessions['s3'] = { repoPath: '/repos/a', days: {} };
    return data;
  }

  it('lists every day of the range, oldest first, zeros included', () => {
    const summary = summarize(sample(), 7, '2026-12-06');
    expect(summary.days.map((d) => d.day)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(summary.days[1]).toEqual({
      day: '2026-12-01',
      costUsd: 1,
      time: { working: HOUR, background: 0, needs_you: 0, idle: HOUR },
    });
    expect(summary.days[2]?.costUsd).toBe(0);
  });

  it('totals repos and sessions in the range only, costliest first, skipping empty ones', () => {
    const summary = summarize(sample(), 7, '2026-12-06');
    expect(summary.sessions.map((s) => [s.sessionId, s.costUsd, s.firstDay, s.lastDay])).toEqual([
      ['s1', 3, '2026-12-01', '2026-12-06'],
      ['s2', 0.5, '2026-12-05', '2026-12-05'],
    ]);
    expect(summary.sessions[0]?.label).toBe('one');
    expect(summary.sessions[1]).not.toHaveProperty('label');
    expect(summary.repos.map((r) => [r.repoPath, r.costUsd])).toEqual([
      ['/repos/a', 3],
      ['/repos/b', 0.5],
    ]);
  });

  it("'all' starts at the first recorded day", () => {
    const summary = summarize(sample(), 'all', '2026-12-06');
    expect(summary.days[0]?.day).toBe('2026-11-01');
    expect(summary.days.at(-1)?.day).toBe('2026-12-06');
    expect(summary.days).toHaveLength(36);
    expect(summary.repos.map((r) => r.repoPath)).toEqual(['/repos/b', '/repos/a']);
  });

  it('with nothing recorded, the range is all zeros', () => {
    const summary = summarize(emptyUsage(), 'all', '2026-12-06');
    expect(summary).toEqual({
      days: [
        {
          day: '2026-12-06',
          costUsd: 0,
          time: { working: 0, background: 0, needs_you: 0, idle: 0 },
        },
      ],
      repos: [],
      sessions: [],
    });
  });

  it('includes the time of sessions still running, up to now', () => {
    const { l } = ledger();
    l.started('s1', REPO, at(6, 10));
    l.state('s1', 'working', at(6, 10));
    expect(l.summary(7, at(6, 10, 30)).sessions[0]?.time.working).toBe(30 * MIN);
  });
});

describe('days and the file shape', () => {
  it('dayOf and addDays use local days, across a month', () => {
    expect(dayOf(at(6, 0, 1))).toBe('2026-12-06');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('accepts only the shape it writes', () => {
    expect(isUsageFile(emptyUsage())).toBe(true);
    expect(isUsageFile({ version: 1, sessions: {} })).toBe(false);
    expect(
      isUsageFile({
        version: 1,
        conversations: {},
        sessions: { s: { repoPath: '/r', days: { 'not-a-day': {} } } },
      }),
    ).toBe(false);
    expect(
      isUsageFile({
        version: 1,
        conversations: { c: { costUsd: -1, at: 0 } },
        sessions: {},
      }),
    ).toBe(false);
  });
});

describe("Canopy's own session (sprint 7.5, P7; T7-1)", () => {
  it('is recorded under its own mark, and summed apart from every repo, in the days only', () => {
    const { l, data } = ledger();
    l.started('canopy', '/data/canopy-session', at(6, 10), true);
    l.cost('canopy', 'c1', 0, at(6, 10));
    l.cost('canopy', 'c1', 0.75, at(6, 10, 5));
    l.state('canopy', 'working', at(6, 10));
    l.state('canopy', 'turn_ended', at(6, 10, 10));
    l.started('s1', REPO, at(6, 10));
    l.cost('s1', 'c2', 0, at(6, 10));
    l.cost('s1', 'c2', 2, at(6, 10, 5));
    l.settle(at(6, 10, 10));
    expect(data.sessions['canopy']?.canopy).toBe(true);
    expect(isUsageFile(l.taken(at(6, 10, 10)))).toBe(true);
    const s = summarize(data, 7, '2026-12-06');
    expect(s.canopy?.costUsd).toBeCloseTo(0.75);
    expect(s.canopy?.time.working).toBe(10 * MIN);
    expect(s.repos.map((r) => r.repoPath)).toEqual([REPO]);
    expect(s.repos[0]?.costUsd).toBeCloseTo(2);
    expect(s.sessions.map((x) => x.sessionId)).toEqual(['s1']);
    expect(s.days.find((d) => d.day === '2026-12-06')?.costUsd).toBeCloseTo(2.75);
  });

  it('keeps counting on the same line when it is resumed under the same id', () => {
    const { l, data } = ledger();
    l.started('canopy', '/data/canopy-session', at(6, 10), true);
    l.cost('canopy', 'c1', 0, at(6, 10));
    l.cost('canopy', 'c1', 1, at(6, 10, 5));
    l.ended('canopy', at(6, 11));
    l.started('canopy', '/data/canopy-session', at(7, 9), true);
    l.cost('canopy', 'c1', 1, at(7, 9)); // the resumed conversation's own total: nothing new
    l.cost('canopy', 'c1', 1.5, at(7, 9, 5));
    expect(Object.keys(data.sessions)).toEqual(['canopy']);
    expect(summarize(data, 7, '2026-12-07').canopy?.costUsd).toBeCloseTo(1.5);
  });

  it('a summary with nothing of it has no Canopy total', () => {
    expect(summarize(emptyUsage(), 7, '2026-12-07').canopy).toBeUndefined();
  });
});

describe('the spend figure (sprint 7.5, P6)', () => {
  it("sums a repo's spend today, its sessions' only, never Canopy's own", () => {
    const { l } = ledger();
    l.started('s1', REPO, at(6, 23), undefined);
    l.cost('s1', 'c1', 0, at(6, 23));
    l.cost('s1', 'c1', 3, at(6, 23, 30)); // yesterday
    l.cost('s1', 'c1', 4, at(7, 0, 10));
    l.started('s2', REPO, at(7, 9));
    l.cost('s2', 'c2', 0, at(7, 9));
    l.cost('s2', 'c2', 2, at(7, 9, 5));
    l.started('other', '/repos/other', at(7, 9));
    l.cost('other', 'c3', 0, at(7, 9));
    l.cost('other', 'c3', 9, at(7, 9, 5));
    l.started('canopy', REPO, at(7, 9), true);
    l.cost('canopy', 'c4', 0, at(7, 9));
    l.cost('canopy', 'c4', 9, at(7, 9, 5));
    expect(l.spentToday(REPO, at(7, 10))).toBeCloseTo(3);
  });

  it('tells once a day when it passes the figure, and again only after a raised figure is passed', () => {
    const { l } = ledger();
    l.started('s1', REPO, at(7, 9));
    l.cost('s1', 'c1', 0, at(7, 9));
    l.cost('s1', 'c1', 5, at(7, 9, 1));
    expect(l.passedFigure(REPO, 5, at(7, 9, 1))).toBeUndefined(); // reaching it isn't passing it
    l.cost('s1', 'c1', 5.01, at(7, 9, 2));
    expect(l.passedFigure(REPO, 5, at(7, 9, 2))).toBeCloseTo(5.01);
    l.cost('s1', 'c1', 8, at(7, 9, 3));
    expect(l.passedFigure(REPO, 5, at(7, 9, 3))).toBeUndefined(); // once a day
    expect(l.passedFigure(REPO, 4, at(7, 9, 3))).toBeUndefined(); // a lowered figure: told already
    expect(l.passedFigure(REPO, 10, at(7, 9, 3))).toBeUndefined(); // raised, not passed yet
    l.cost('s1', 'c1', 11, at(7, 9, 4));
    expect(l.passedFigure(REPO, 10, at(7, 9, 4))).toBeCloseTo(11); // raised and passed: again
    // The next day starts over.
    l.cost('s1', 'c1', 17, at(8, 9));
    expect(l.passedFigure(REPO, 5, at(8, 9))).toBeCloseTo(6);
  });

  it('says the spend while it is past the figure, every time, and not the next day (T7-4)', () => {
    const { l } = ledger();
    l.started('s1', REPO, at(7, 9));
    l.cost('s1', 'c1', 0, at(7, 9));
    l.cost('s1', 'c1', 5, at(7, 9, 1));
    expect(l.overFigure(REPO, 5, at(7, 9, 1))).toBeUndefined(); // reaching it isn't passing it
    l.cost('s1', 'c1', 6, at(7, 9, 2));
    expect(l.passedFigure(REPO, 5, at(7, 9, 2))).toBeCloseTo(6);
    expect(l.overFigure(REPO, 5, at(7, 9, 3))).toBeCloseTo(6); // still past, though told already
    expect(l.overFigure(REPO, 10, at(7, 9, 3))).toBeUndefined(); // a raised figure
    expect(l.overFigure(REPO, 5, at(8, 0, 1))).toBeUndefined(); // a new day
  });

  it('keeps the day it told across a relaunch, in usage.json', () => {
    const { l } = ledger();
    l.started('s1', REPO, at(7, 9));
    l.cost('s1', 'c1', 0, at(7, 9));
    l.cost('s1', 'c1', 6, at(7, 9, 1));
    expect(l.passedFigure(REPO, 5, at(7, 9, 1))).toBeCloseTo(6);
    const saved = JSON.parse(JSON.stringify(l.taken(at(7, 9, 2)))) as unknown;
    expect(isUsageFile(saved)).toBe(true);
    const again = new UsageLedger(saved as UsageFile);
    expect(again.passedFigure(REPO, 5, at(7, 12))).toBeUndefined();
  });
});

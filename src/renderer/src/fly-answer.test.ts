import { describe, expect, it } from 'vitest';

import {
  answersChoice,
  EMPTY_DRAFT,
  hooksLine,
  optionKeys,
  promptProblem,
  questionsAnswered,
  togglePick,
  unansweredLine,
} from './fly-answer';

describe("a question card's answer (sprint 7.2, P5)", () => {
  it('takes one pick of a single-select question, and toggles a multi-select', () => {
    const single = togglePick(togglePick(EMPTY_DRAFT, 'Red', false), 'Blue', false);
    expect(single.picks).toEqual(['Blue']);
    const multi = togglePick(togglePick(EMPTY_DRAFT, 'Red', true), 'Blue', true);
    expect(multi.picks).toEqual(['Red', 'Blue']);
    expect(togglePick(multi, 'Red', true).picks).toEqual(['Blue']);
  });

  it('is ready once every question has a pick or typed text, and sends them all at once', () => {
    const blue = { picks: ['Blue'], typed: '' };
    const drafts = [blue, { picks: [], typed: '  Large-ish ' }];
    expect(questionsAnswered(drafts, 2)).toBe(true);
    expect(questionsAnswered([blue], 2)).toBe(false);
    expect(questionsAnswered([blue, EMPTY_DRAFT], 2)).toBe(false);
    expect(answersChoice(drafts)).toEqual({
      kind: 'answers',
      answers: [{ picks: ['Blue'] }, { picks: [], typed: 'Large-ish' }],
    });
  });

  it('names the questions still unanswered on a card of several (T7-22)', () => {
    const questions = [
      { question: 'Which colour?', header: 'Colour', options: [], multiSelect: false },
      { question: 'Which size?', options: [], multiSelect: false },
      { question: 'Which shape?', header: 'Shape', options: [], multiSelect: false },
    ];
    const blue = { picks: ['Blue'], typed: '' };
    expect(unansweredLine(questions, [])).toBe(
      'Still to answer: “Colour”, “Which size?” and “Shape”',
    );
    expect(unansweredLine(questions, [blue, EMPTY_DRAFT, { picks: [], typed: ' ' }])).toBe(
      'Still to answer: “Which size?” and “Shape”',
    );
    expect(unansweredLine(questions, [blue, blue, EMPTY_DRAFT])).toBe('Still to answer: “Shape”');
    expect(unansweredLine(questions, [blue, blue, blue])).toBeUndefined();
    expect(unansweredLine(questions.slice(0, 1), [])).toBeUndefined();
  });

  it('numbers every question’s options in turn, the first nine', () => {
    const keys = optionKeys({
      kind: 'question',
      questions: [
        { question: 'A?', options: [{ label: 'Red' }, { label: 'Blue' }], multiSelect: false },
        { question: 'B?', options: [{ label: 'Small' }], multiSelect: false },
      ],
    });
    expect([...keys]).toEqual([
      ['1', { question: 0, label: 'Red' }],
      ['2', { question: 0, label: 'Blue' }],
      ['3', { question: 1, label: 'Small' }],
    ]);
  });
});

describe("a card's prompt (P7, P9)", () => {
  it('refuses one empty or over 8 KiB in the window, as main does', () => {
    expect(promptProblem('  \n')).toBe('Type a prompt first.');
    expect(promptProblem('x'.repeat(8192))).toBeUndefined();
    expect(promptProblem('x'.repeat(8193))).toContain('over the 8 KiB');
    // Bytes, not characters: 2,800 three-byte characters are 8,400 bytes.
    expect(promptProblem('€'.repeat(2800))).toContain('8.2 KiB');
  });
});

describe('hooks waiting (P12)', () => {
  it('says how many wait and the oldest’s wait, and nothing when none do', () => {
    expect(hooksLine(undefined, 0)).toBeUndefined();
    expect(hooksLine({ count: 1, since: 0 }, 30_000)).toBe(
      '1 hook waits for an answer · the oldest under a minute',
    );
    expect(hooksLine({ count: 3, since: 0 }, 5 * 60_000)).toBe(
      '3 hooks wait for an answer · the oldest 5 min',
    );
    expect(hooksLine({ count: 2, since: 0 }, 3 * 3_600_000)).toContain('the oldest 3 h');
  });
});

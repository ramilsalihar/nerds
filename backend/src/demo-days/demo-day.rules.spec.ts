import { DemoDayStatus } from '../generated/prisma/enums.js';
import {
  DEFAULT_CRITERIA,
  canJudgeScore,
  scoresToMove,
  judgeNameKey,
  juryCodeMatches,
  JURY_CODE_LENGTH,
  STANDARD_RUBRIC,
  cleanRubric,
  generateJuryCode,
  rubricProblem,
  JOIN_CODE_LENGTH,
  canTransition,
  criteriaProblem,
  isValidScore,
  judgeTotal,
  generateJoinCode,
  isLikeCapEditable,
  isLineupEditable,
  isPermutationOf,
  isPubliclyVisible,
} from './demo-day.rules.js';

describe('canTransition', () => {
  it('moves forward one step at a time', () => {
    expect(canTransition(DemoDayStatus.draft, DemoDayStatus.published)).toBe(true);
    expect(canTransition(DemoDayStatus.published, DemoDayStatus.voting_open)).toBe(true);
    expect(canTransition(DemoDayStatus.voting_open, DemoDayStatus.voting_closed)).toBe(true);
    expect(canTransition(DemoDayStatus.voting_closed, DemoDayStatus.results_published)).toBe(true);
  });

  it('allows stepping back to fix mistakes', () => {
    expect(canTransition(DemoDayStatus.published, DemoDayStatus.draft)).toBe(true);
    expect(canTransition(DemoDayStatus.voting_closed, DemoDayStatus.voting_open)).toBe(true);
    expect(canTransition(DemoDayStatus.results_published, DemoDayStatus.voting_closed)).toBe(true);
  });

  it('rejects skipping steps and no-op moves', () => {
    expect(canTransition(DemoDayStatus.draft, DemoDayStatus.voting_open)).toBe(false);
    expect(canTransition(DemoDayStatus.published, DemoDayStatus.results_published)).toBe(false);
    expect(canTransition(DemoDayStatus.results_published, DemoDayStatus.draft)).toBe(false);
    expect(canTransition(DemoDayStatus.voting_open, DemoDayStatus.voting_open)).toBe(false);
  });
});

describe('status rules', () => {
  it('hides drafts from the public', () => {
    expect(isPubliclyVisible(DemoDayStatus.draft)).toBe(false);
    expect(isPubliclyVisible(DemoDayStatus.published)).toBe(true);
  });

  it('locks the lineup once results are public', () => {
    expect(isLineupEditable(DemoDayStatus.voting_closed)).toBe(true);
    expect(isLineupEditable(DemoDayStatus.results_published)).toBe(false);
  });

  it('freezes the like cap once voting has started', () => {
    expect(isLikeCapEditable(DemoDayStatus.published)).toBe(true);
    expect(isLikeCapEditable(DemoDayStatus.voting_open)).toBe(false);
  });
});

describe('DEFAULT_CRITERIA', () => {
  it('weights sum to 100', () => {
    expect(DEFAULT_CRITERIA.reduce((sum, c) => sum + c.weight, 0)).toBe(100);
  });

  it('is the standard rubric: five criteria weighted 20/20/20/25/15', () => {
    expect(DEFAULT_CRITERIA.map((c) => c.weight)).toEqual([20, 20, 20, 25, 15]);
    expect(DEFAULT_CRITERIA.every((c) => c.description.length > 0)).toBe(true);
  });
});

describe('STANDARD_RUBRIC', () => {
  it('passes its own validation', () => {
    expect(rubricProblem(STANDARD_RUBRIC)).toBeNull();
  });

  it('has bands covering 1–10 in pairs', () => {
    expect(STANDARD_RUBRIC.bands.map((b) => [b.from, b.to])).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
      [9, 10],
    ]);
  });
});

describe('rubricProblem', () => {
  const empty = { goal: null, bands: [], notes: [], emphasis: null };
  const bands = (...ranges: [number, number][]) => ranges.map(([from, to]) => ({ from, to, label: `${from}-${to}` }));

  it('accepts an empty rubric and a single full-range band', () => {
    expect(rubricProblem(empty)).toBeNull();
    expect(rubricProblem({ ...empty, bands: bands([1, 10]) })).toBeNull();
  });

  it('rejects gaps, overlaps, wrong start or end', () => {
    expect(rubricProblem({ ...empty, bands: bands([1, 4], [6, 10]) })).toMatch(/начинаться с 5/);
    expect(rubricProblem({ ...empty, bands: bands([1, 5], [5, 10]) })).toMatch(/начинаться с 6/);
    expect(rubricProblem({ ...empty, bands: bands([0, 10]) })).toMatch(/начинаться с 1/);
    expect(rubricProblem({ ...empty, bands: bands([1, 8]) })).toMatch(/заканчиваться на 10/);
    expect(rubricProblem({ ...empty, bands: bands([1, 2], [3, 11]) })).toMatch(/заканчиваться на 10/);
  });

  it('rejects backwards, fractional and unlabeled bands', () => {
    expect(rubricProblem({ ...empty, bands: [{ from: 1, to: 0, label: 'x' }] })).toMatch(/конец меньше начала/);
    expect(rubricProblem({ ...empty, bands: [{ from: 1, to: 9.5, label: 'x' }] })).toMatch(/целыми числами/);
    expect(rubricProblem({ ...empty, bands: [{ from: 1, to: 10, label: '  ' }] })).toMatch(/нужно описание/);
  });

  it('rejects empty or too many notes and overlong text', () => {
    expect(rubricProblem({ ...empty, notes: ['ok', ' '] })).toMatch(/пустыми/);
    expect(rubricProblem({ ...empty, notes: Array.from({ length: 11 }, () => 'n') })).toMatch(/Не больше 10/);
    expect(rubricProblem({ ...empty, goal: 'x'.repeat(501) })).toMatch(/Цель/);
  });
});

describe('cleanRubric', () => {
  it('trims text and turns blank goal and key point into null', () => {
    expect(cleanRubric({ goal: '  ', bands: [{ from: 1, to: 10, label: ' ok ' }], notes: [' a '], emphasis: ' b ' })).toEqual({
      goal: null,
      bands: [{ from: 1, to: 10, label: 'ok' }],
      notes: ['a'],
      emphasis: 'b',
    });
  });
});

describe('generateJuryCode', () => {
  it('is longer than the join code and uses the same alphabet', () => {
    const code = generateJuryCode();
    expect(code).toHaveLength(JURY_CODE_LENGTH);
    expect(JURY_CODE_LENGTH).toBeGreaterThan(JOIN_CODE_LENGTH);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]+$/);
  });
});

describe('generateJoinCode', () => {
  it('uses only unambiguous characters', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateJoinCode();
      expect(code).toHaveLength(JOIN_CODE_LENGTH);
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]+$/);
    }
  });
});

describe('isPermutationOf', () => {
  it('accepts every id exactly once in any order', () => {
    expect(isPermutationOf(['b', 'a', 'c'], ['a', 'b', 'c'])).toBe(true);
  });

  it('rejects missing, extra, duplicate or unknown ids', () => {
    expect(isPermutationOf(['a', 'b'], ['a', 'b', 'c'])).toBe(false);
    expect(isPermutationOf(['a', 'b', 'c', 'd'], ['a', 'b', 'c'])).toBe(false);
    expect(isPermutationOf(['a', 'a', 'b'], ['a', 'b', 'c'])).toBe(false);
    expect(isPermutationOf(['a', 'b', 'x'], ['a', 'b', 'c'])).toBe(false);
  });
});

describe('criteriaProblem', () => {
  const ok = [
    { name: 'Pitch', weight: 40, maxScore: 10 },
    { name: 'Product', weight: 60, maxScore: 10 },
  ];

  it('accepts a valid list', () => {
    expect(criteriaProblem(ok)).toBeNull();
    expect(criteriaProblem([...DEFAULT_CRITERIA].map((c) => ({ ...c, maxScore: 10 })))).toBeNull();
  });

  it('requires weights to sum to 100', () => {
    expect(criteriaProblem([{ ...ok[0], weight: 30 }, ok[1]])).toMatch(/весов — 90%/);
  });

  it('rejects empty, duplicate and out-of-range entries', () => {
    expect(criteriaProblem([])).toMatch(/хотя бы один/);
    expect(criteriaProblem([{ ...ok[0], name: '  ' }, ok[1]])).toMatch(/должно быть название/);
    expect(criteriaProblem([ok[0], { ...ok[1], name: ' pitch ' }])).toMatch(/указан дважды/);
    expect(criteriaProblem([{ ...ok[0], weight: 0 }, { ...ok[1], weight: 100 }])).toMatch(/Вес/);
    expect(criteriaProblem([{ ...ok[0], weight: 40.5 }, { ...ok[1], weight: 59.5 }])).toMatch(/целым числом/);
    expect(criteriaProblem([{ ...ok[0], maxScore: 0 }, ok[1]])).toMatch(/Макс. оценка/);
  });
});

describe('isValidScore', () => {
  it('accepts whole points from 1 to max', () => {
    expect(isValidScore(1, 10)).toBe(true);
    expect(isValidScore(7, 10)).toBe(true);
    expect(isValidScore(10, 10)).toBe(true);
  });

  it('rejects 0, halves, overflow and non-numbers', () => {
    expect(isValidScore(0, 10)).toBe(false);
    expect(isValidScore(7.5, 10)).toBe(false);
    expect(isValidScore(-1, 10)).toBe(false);
    expect(isValidScore(11, 10)).toBe(false);
    expect(isValidScore(Number.NaN, 10)).toBe(false);
  });
});

describe('judgeTotal', () => {
  const criteria = [
    { id: 'a', weight: 30, maxScore: 10 },
    { id: 'b', weight: 70, maxScore: 5 },
  ];

  it('weights each criterion and scales to 100', () => {
    // 8/10 * 30 + 4/5 * 70 = 24 + 56 = 80
    expect(judgeTotal(criteria, new Map([['a', 8], ['b', 4]]))).toBe(80);
    expect(judgeTotal(criteria, new Map([['a', 10], ['b', 5]]))).toBe(100);
  });

  it('rounds to one decimal', () => {
    // 7.5/10 * 30 + 3/5 * 70 = 22.5 + 42 = 64.5 ; 3.5/5*70 = 49 → 71.5
    expect(judgeTotal(criteria, new Map([['a', 7.5], ['b', 3.5]]))).toBe(71.5);
  });

  it('is null until every criterion is scored', () => {
    expect(judgeTotal(criteria, new Map([['a', 8]]))).toBeNull();
  });
});

describe('juryCodeMatches', () => {
  it('ignores case and surrounding spaces', () => {
    expect(juryCodeMatches('AB23CD45', ' ab23cd45 ')).toBe(true);
    expect(juryCodeMatches('AB23CD45', 'AB23CD46')).toBe(false);
    expect(juryCodeMatches('AB23CD45', '')).toBe(false);
  });
});

describe('judgeNameKey', () => {
  it('treats case and extra spaces as the same judge, in Latin and Cyrillic', () => {
    expect(judgeNameKey('  Aisha   K. ')).toBe(judgeNameKey('aisha k.'));
    expect(judgeNameKey('Айша Кадырова')).toBe(judgeNameKey('АЙША  кадырова'));
  });

  it('keeps different names apart', () => {
    expect(judgeNameKey('Aisha')).not.toBe(judgeNameKey('Айша'));
    expect(judgeNameKey('Judge 1')).not.toBe(judgeNameKey('Judge 2'));
  });
});

describe('canJudgeScore', () => {
  it('is open from the public board until results are published', () => {
    expect(canJudgeScore(DemoDayStatus.draft)).toBe(false);
    expect(canJudgeScore(DemoDayStatus.published)).toBe(true);
    expect(canJudgeScore(DemoDayStatus.voting_open)).toBe(true);
    expect(canJudgeScore(DemoDayStatus.voting_closed)).toBe(true);
    expect(canJudgeScore(DemoDayStatus.results_published)).toBe(false);
  });
});

describe('scoresToMove', () => {
  const cell = (presenterId: string, criterionId: string, value = 5) => ({ presenterId, criterionId, value });

  it('moves only cells the target judge left empty', () => {
    const source = [cell('p1', 'c1', 9), cell('p1', 'c2', 8), cell('p2', 'c1', 7)];
    const target = [cell('p1', 'c1', 3)];
    expect(scoresToMove(source, target)).toEqual([cell('p1', 'c2', 8), cell('p2', 'c1', 7)]);
  });

  it('moves everything into an empty judge and nothing from an empty one', () => {
    const source = [cell('p1', 'c1')];
    expect(scoresToMove(source, [])).toEqual(source);
    expect(scoresToMove([], source)).toEqual([]);
  });
});

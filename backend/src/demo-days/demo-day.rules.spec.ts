import { DemoDayStatus } from '../generated/prisma/enums.js';
import {
  DEFAULT_CRITERIA,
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
    expect(criteriaProblem([{ ...ok[0], weight: 30 }, ok[1]])).toMatch(/add up to 90%/);
  });

  it('rejects empty, duplicate and out-of-range entries', () => {
    expect(criteriaProblem([])).toMatch(/at least one/);
    expect(criteriaProblem([{ ...ok[0], name: '  ' }, ok[1]])).toMatch(/needs a name/);
    expect(criteriaProblem([ok[0], { ...ok[1], name: ' pitch ' }])).toMatch(/listed twice/);
    expect(criteriaProblem([{ ...ok[0], weight: 0 }, { ...ok[1], weight: 100 }])).toMatch(/Weight/);
    expect(criteriaProblem([{ ...ok[0], weight: 40.5 }, { ...ok[1], weight: 59.5 }])).toMatch(/whole number/);
    expect(criteriaProblem([{ ...ok[0], maxScore: 0 }, ok[1]])).toMatch(/Max score/);
  });
});

describe('isValidScore', () => {
  it('accepts half points within range', () => {
    expect(isValidScore(0, 10)).toBe(true);
    expect(isValidScore(7.5, 10)).toBe(true);
    expect(isValidScore(10, 10)).toBe(true);
  });

  it('rejects negatives, overflow and other fractions', () => {
    expect(isValidScore(-1, 10)).toBe(false);
    expect(isValidScore(10.5, 10)).toBe(false);
    expect(isValidScore(7.3, 10)).toBe(false);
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

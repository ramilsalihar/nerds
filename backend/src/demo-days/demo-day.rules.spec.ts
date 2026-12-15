import { DemoDayStatus } from '../generated/prisma/enums.js';
import {
  DEFAULT_CRITERIA,
  JOIN_CODE_LENGTH,
  canTransition,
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

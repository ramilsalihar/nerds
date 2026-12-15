import { randomInt } from 'node:crypto';
import { DemoDayStatus } from '../generated/prisma/enums.js';

// Allowed status moves. Forward one step at a time, plus a few steps back so an
// admin can fix a mistake (unpublish a board, reopen voting, unpublish results).
const TRANSITIONS: Record<DemoDayStatus, DemoDayStatus[]> = {
  [DemoDayStatus.draft]: [DemoDayStatus.published],
  [DemoDayStatus.published]: [DemoDayStatus.draft, DemoDayStatus.voting_open],
  [DemoDayStatus.voting_open]: [DemoDayStatus.published, DemoDayStatus.voting_closed],
  [DemoDayStatus.voting_closed]: [DemoDayStatus.voting_open, DemoDayStatus.results_published],
  [DemoDayStatus.results_published]: [DemoDayStatus.voting_closed],
};

export function canTransition(from: DemoDayStatus, to: DemoDayStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function allowedTransitions(from: DemoDayStatus): DemoDayStatus[] {
  return TRANSITIONS[from];
}

// Presenters, criteria and judges stay editable until results are public.
export function isLineupEditable(status: DemoDayStatus): boolean {
  return status !== DemoDayStatus.results_published;
}

// The like cap can't change once viewers have started liking.
export function isLikeCapEditable(status: DemoDayStatus): boolean {
  return status === DemoDayStatus.draft || status === DemoDayStatus.published;
}

// Draft demo days are visible to admins only.
export function isPubliclyVisible(status: DemoDayStatus): boolean {
  return status !== DemoDayStatus.draft;
}

export const DEFAULT_CRITERIA = [
  { name: 'Problem & idea', weight: 20, description: 'Real problem, clear audience, original angle' },
  { name: 'Product & demo', weight: 30, description: 'Working product, quality of the live demo, UX' },
  { name: 'Technical execution', weight: 20, description: 'Architecture, difficulty, code quality' },
  { name: 'Traction', weight: 15, description: 'Users, revenue, feedback, growth' },
  { name: 'Pitch', weight: 15, description: 'Clarity, storytelling, handling questions' },
] as const;

// No 0/O, 1/I/L: the code is read off a projector and sometimes typed by hand.
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 6;

export function generateJoinCode(): string {
  let code = '';
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) {
    code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  }
  return code;
}

// A reorder request must name every current presenter exactly once.
export function isPermutationOf(requested: string[], existing: string[]): boolean {
  if (requested.length !== existing.length) return false;
  const want = new Set(requested);
  if (want.size !== requested.length) return false;
  return existing.every((id) => want.has(id));
}

// Viewers can join once the board is public and until voting closes, so people
// can sign in while waiting for voting to open.
export function canJoin(status: DemoDayStatus): boolean {
  return status === DemoDayStatus.published || status === DemoDayStatus.voting_open;
}

export function canLike(status: DemoDayStatus): boolean {
  return status === DemoDayStatus.voting_open;
}

// Join codes are shown in capitals but people type them any way.
export function joinCodeMatches(expected: string, given: string): boolean {
  return expected === given.trim().toUpperCase();
}

// ---- Jury ------------------------------------------------------------------

export const MAX_CRITERIA = 10;

export interface CriterionInput {
  name: string;
  description?: string | null;
  weight: number;
  maxScore: number;
}

// Returns a reason the list can't be saved, or null when it's fine.
export function criteriaProblem(criteria: CriterionInput[]): string | null {
  if (criteria.length === 0) return 'Add at least one criterion';
  if (criteria.length > MAX_CRITERIA) return `At most ${MAX_CRITERIA} criteria`;
  const names = new Set<string>();
  for (const c of criteria) {
    const name = c.name.trim();
    if (!name) return 'Every criterion needs a name';
    const key = name.toLowerCase();
    if (names.has(key)) return `"${name}" is listed twice`;
    names.add(key);
    if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 100) return `Weight of "${name}" must be a whole number from 1 to 100`;
    if (!Number.isInteger(c.maxScore) || c.maxScore < 1 || c.maxScore > 100) return `Max score of "${name}" must be a whole number from 1 to 100`;
  }
  const total = criteria.reduce((sum, c) => sum + c.weight, 0);
  if (total !== 100) return `Weights add up to ${total}%. They must add up to 100%.`;
  return null;
}

// Judges score in half points: 0, 0.5, 1 … maxScore.
export function isValidScore(value: number, maxScore: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= maxScore && Number.isInteger(value * 2);
}

// One judge's total for one presenter, out of 100. Null until every criterion
// has a score, so a half-filled sheet doesn't look like a low score.
export function judgeTotal(
  criteria: { id: string; weight: number; maxScore: number }[],
  valueByCriterion: Map<string, number>,
): number | null {
  let total = 0;
  for (const c of criteria) {
    const value = valueByCriterion.get(c.id);
    if (value === undefined) return null;
    total += (value / c.maxScore) * c.weight;
  }
  return Math.round(total * 10) / 10;
}

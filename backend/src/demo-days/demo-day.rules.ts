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

// The standard Demo Day rubric. New demo days start with it; admins can edit it
// per event or load it again on an older one.
export const DEFAULT_CRITERIA = [
  {
    name: 'Актуальность и ценность',
    weight: 20,
    description: 'Какую проблему решает продукт? Кто целевая аудитория? Насколько полезно решение?',
  },
  {
    name: 'Реализация и инициативность',
    weight: 20,
    description:
      'Что студент сделал самостоятельно? Какие трудности преодолел? Насколько эффективно использовал доступные ресурсы?',
  },
  {
    name: 'Качество продукта',
    weight: 20,
    description: 'Работает ли продукт? Насколько он удобен, функционален и готов к использованию?',
  },
  {
    name: 'Коммерческий потенциал и результаты',
    weight: 25,
    description: 'Есть ли реальные клиенты, доход, подтверждённый спрос или перспективы монетизации?',
  },
  {
    name: 'Презентация и ответы на вопросы',
    weight: 15,
    description:
      'Насколько понятно студент представил проект, продемонстрировал продукт и аргументировал свои решения?',
  },
] as const;

// Judges score every criterion with a whole number in this range.
export const SCORE_MIN = 1;
export const SCORE_MAX = 10;

export interface RubricBand {
  from: number;
  to: number;
  label: string;
}

// Guidance shown to judges next to the criteria. Display only: it never
// changes how totals are calculated, so it stays editable while scoring.
export interface Rubric {
  goal: string | null;
  bands: RubricBand[];
  notes: string[];
  emphasis: string | null;
}

export const STANDARD_RUBRIC: Rubric = {
  goal: 'Оценить способность студента самостоятельно реализовать программный продукт, решить реальную проблему и достичь практических результатов.',
  bands: [
    { from: 1, to: 2, label: 'Критерий практически не раскрыт' },
    { from: 3, to: 4, label: 'Слабый результат' },
    { from: 5, to: 6, label: 'Удовлетворительный результат' },
    { from: 7, to: 8, label: 'Хороший, убедительный результат' },
    { from: 9, to: 10, label: 'Выдающийся результат, подкреплённый фактами' },
  ],
  notes: [
    'Отсутствие дохода не означает низкую оценку, если студент подтвердил востребованность продукта другими способами.',
    'Использование ИИ не снижает оценку, если студент понимает свой продукт и способен обосновать принятые решения.',
  ],
  emphasis: 'Главный акцент — не количество написанного кода, а способность создавать ценность и достигать реальных результатов.',
};

export const RUBRIC_LIMITS = { goal: 500, label: 120, notes: 10, note: 300, emphasis: 300 } as const;

// Returns a reason the rubric can't be saved, or null when it's fine.
// Bands are optional, but when present they must cover 1–10 in order with no gaps.
export function rubricProblem(rubric: Rubric): string | null {
  if ((rubric.goal?.length ?? 0) > RUBRIC_LIMITS.goal) return `Цель длиннее ${RUBRIC_LIMITS.goal} символов`;
  if ((rubric.emphasis?.length ?? 0) > RUBRIC_LIMITS.emphasis) return `Главное длиннее ${RUBRIC_LIMITS.emphasis} символов`;
  if (rubric.notes.length > RUBRIC_LIMITS.notes) return `Не больше ${RUBRIC_LIMITS.notes} заметок`;
  if (rubric.notes.some((n) => !n.trim())) return 'Заметки не могут быть пустыми';
  if (rubric.notes.some((n) => n.length > RUBRIC_LIMITS.note)) return `Каждая заметка — не длиннее ${RUBRIC_LIMITS.note} символов`;

  let next = SCORE_MIN;
  for (const band of rubric.bands) {
    if (!Number.isInteger(band.from) || !Number.isInteger(band.to)) return 'Диапазоны шкалы задаются целыми числами';
    if (band.from !== next) return `Следующий диапазон шкалы должен начинаться с ${next} (диапазоны покрывают ${SCORE_MIN}–${SCORE_MAX} по порядку, без пропусков)`;
    if (band.to < band.from) return `В диапазоне ${band.from}–${band.to} конец меньше начала`;
    if (!band.label.trim()) return `Для диапазона ${band.from}–${band.to} нужно описание`;
    if (band.label.length > RUBRIC_LIMITS.label) return `Описание диапазона ${band.from}–${band.to} длиннее ${RUBRIC_LIMITS.label} символов`;
    next = band.to + 1;
  }
  if (rubric.bands.length > 0 && next !== SCORE_MAX + 1) return `Шкала должна заканчиваться на ${SCORE_MAX}`;
  return null;
}

// Trims text and drops empty strings to null, so stored rubrics are tidy.
export function cleanRubric(rubric: Rubric): Rubric {
  const text = (v: string | null) => v?.trim() || null;
  return {
    goal: text(rubric.goal),
    bands: rubric.bands.map((b) => ({ from: b.from, to: b.to, label: b.label.trim() })),
    notes: rubric.notes.map((n) => n.trim()),
    emphasis: text(rubric.emphasis),
  };
}

// No 0/O, 1/I/L: the code is read off a projector and sometimes typed by hand.
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 6;

export const JURY_CODE_LENGTH = 8;

function randomCode(length: number): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  }
  return code;
}

export function generateJoinCode(): string {
  return randomCode(JOIN_CODE_LENGTH);
}

// Longer than the viewer code: it is sent privately, never read off a screen.
export function generateJuryCode(): string {
  return randomCode(JURY_CODE_LENGTH);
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
  if (criteria.length === 0) return 'Добавьте хотя бы один критерий';
  if (criteria.length > MAX_CRITERIA) return `Не больше ${MAX_CRITERIA} критериев`;
  const names = new Set<string>();
  for (const c of criteria) {
    const name = c.name.trim();
    if (!name) return 'У каждого критерия должно быть название';
    const key = name.toLowerCase();
    if (names.has(key)) return `«${name}» указан дважды`;
    names.add(key);
    if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 100) return `Вес «${name}» должен быть целым числом от 1 до 100`;
    if (!Number.isInteger(c.maxScore) || c.maxScore < 1 || c.maxScore > 100) return `Макс. оценка «${name}» должна быть целым числом от 1 до 100`;
  }
  const total = criteria.reduce((sum, c) => sum + c.weight, 0);
  if (total !== 100) return `Сумма весов — ${total}%, а должна быть 100%.`;
  return null;
}

// Judges score whole points: 1 … maxScore (10 by default).
export function isValidScore(value: number, maxScore: number): boolean {
  return Number.isInteger(value) && value >= SCORE_MIN && value <= maxScore;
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

// ---- Jury link ---------------------------------------------------------------

// Judges type the code in by hand rarely, but links get retyped; be lenient.
export function juryCodeMatches(expected: string, given: string): boolean {
  return expected === given.trim().toUpperCase();
}

// "Айша  К." and "айша к." are the same judge: the name is how a judge
// gets back to their sheet on another device.
export function judgeNameKey(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('ru');
}

export const JUDGE_NAME_MAX = 60;
export const JUDGE_NOTE_MAX = 1000;

// Judges score from the moment the board is public until results are published.
export function canJudgeScore(status: DemoDayStatus): boolean {
  return status === DemoDayStatus.published || status === DemoDayStatus.voting_open || status === DemoDayStatus.voting_closed;
}

// Merging judge A into judge B (e.g. "Aisha" and "Айша" are one person):
// A's scores fill the cells B left empty; where both scored, B's value stays.
export function scoresToMove<T extends { presenterId: string; criterionId: string }>(source: T[], target: { presenterId: string; criterionId: string }[]): T[] {
  const taken = new Set(target.map((t) => `${t.presenterId}:${t.criterionId}`));
  return source.filter((s) => !taken.has(`${s.presenterId}:${s.criterionId}`));
}

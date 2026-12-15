// Pure ranking logic for demo-day results. See commands/demo-day.md, section 7.

export interface RankCriterion {
  id: string;
  weight: number;
  maxScore: number;
}

export interface RankScore {
  presenterId: string;
  judgeId: string;
  criterionId: string;
  value: number;
}

export interface CriterionAverage {
  criterionId: string;
  /** Mean of the judges who scored this criterion; null when nobody did. */
  average: number | null;
  /** How many judges scored it. */
  count: number;
}

export interface JuryRow {
  presenterId: string;
  /** 1-based, ties share a rank (1, 2, 2, 4). null when not scored at all. */
  rank: number | null;
  /** 0–100, one decimal. null when not scored at all. */
  juryScore: number | null;
  /** Every judge scored every criterion. */
  complete: boolean;
  /** Cells still empty: judges × criteria minus scores entered. */
  missing: number;
  criteria: CriterionAverage[];
}

export interface LikeRow {
  presenterId: string;
  likes: number;
  /** 1-based, ties share a rank. */
  rank: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Standard competition ranking: equal values share a rank and the next rank
 * skips (1, 2, 2, 4). `items` must already be sorted best first.
 */
export function competitionRanks<T>(items: T[], valueOf: (item: T) => number): number[] {
  const ranks: number[] = [];
  items.forEach((item, i) => {
    ranks.push(i > 0 && valueOf(item) === valueOf(items[i - 1]) ? ranks[i - 1] : i + 1);
  });
  return ranks;
}

/**
 * Jury ranking. Per criterion, average the judges who scored it; the jury
 * score is Σ (average / maxScore) × weight. Averaging per criterion means one
 * missing cell doesn't wipe out a judge's other scores.
 *
 * `presenterIds` is the running order; it breaks ties in display order and
 * orders the unscored presenters, who go last.
 */
export function rankJury(presenterIds: string[], criteria: RankCriterion[], judgeCount: number, scores: RankScore[]): JuryRow[] {
  const byPresenter = new Map<string, Map<string, number[]>>();
  for (const s of scores) {
    let perCriterion = byPresenter.get(s.presenterId);
    if (!perCriterion) byPresenter.set(s.presenterId, (perCriterion = new Map()));
    const values = perCriterion.get(s.criterionId) ?? [];
    values.push(s.value);
    perCriterion.set(s.criterionId, values);
  }

  const cellsPerPresenter = judgeCount * criteria.length;
  const rows = presenterIds.map((presenterId, position) => {
    const perCriterion = byPresenter.get(presenterId);
    let entered = 0;
    let total = 0;
    const averages = criteria.map((c) => {
      const values = perCriterion?.get(c.id) ?? [];
      entered += values.length;
      if (values.length === 0) return { criterionId: c.id, average: null, count: 0 };
      const average = values.reduce((a, b) => a + b, 0) / values.length;
      total += (average / c.maxScore) * c.weight;
      return { criterionId: c.id, average: round2(average), count: values.length };
    });
    const scored = entered > 0;
    return {
      position,
      row: {
        presenterId,
        rank: null as number | null,
        juryScore: scored ? round1(total) : null,
        complete: cellsPerPresenter > 0 && entered >= cellsPerPresenter,
        missing: Math.max(cellsPerPresenter - entered, 0),
        criteria: averages,
      },
    };
  });

  const scoredRows = rows.filter((r) => r.row.juryScore !== null).sort((a, b) => b.row.juryScore! - a.row.juryScore! || a.position - b.position);
  const ranks = competitionRanks(scoredRows, (r) => r.row.juryScore!);
  scoredRows.forEach((r, i) => (r.row.rank = ranks[i]));
  const unscored = rows.filter((r) => r.row.juryScore === null);
  return [...scoredRows, ...unscored].map((r) => r.row);
}

/** Viewer's Choice: most likes first, ties share a rank, running order breaks display ties. */
export function rankLikes(presenterIds: string[], likeCounts: Map<string, number>): LikeRow[] {
  const rows = presenterIds
    .map((presenterId, position) => ({ position, presenterId, likes: likeCounts.get(presenterId) ?? 0 }))
    .sort((a, b) => b.likes - a.likes || a.position - b.position);
  const ranks = competitionRanks(rows, (r) => r.likes);
  return rows.map((r, i) => ({ presenterId: r.presenterId, likes: r.likes, rank: ranks[i] }));
}

/** Jury places 1–3 (ties included, so there can be more than three names). */
export function juryPodium(rows: JuryRow[]): JuryRow[] {
  return rows.filter((r) => r.rank !== null && r.rank <= 3);
}

/** Everyone tied for the most likes. Nobody wins with zero likes. */
export function viewersChoiceWinners(rows: LikeRow[]): LikeRow[] {
  return rows.filter((r) => r.rank === 1 && r.likes > 0);
}

export type AwardKind = 'jury_first' | 'jury_second' | 'jury_third' | 'viewers_choice';

export interface AwardDraft {
  projectId: string;
  kind: AwardKind;
  points: number;
}

const JURY_KIND: Record<number, AwardKind> = { 1: 'jury_first', 2: 'jury_second', 3: 'jury_third' };

/**
 * Awards written when results are published: jury places 1–3 and Viewer's
 * Choice. Ties: every tied project gets the award. Points are copied from
 * `points` so later changes to the constants don't rewrite past results.
 */
export function awardsFromResults(
  jury: JuryRow[],
  likes: LikeRow[],
  projectOf: Map<string, string>,
  points: Record<AwardKind, number>,
): AwardDraft[] {
  const award = (presenterId: string, kind: AwardKind): AwardDraft => ({ projectId: projectOf.get(presenterId)!, kind, points: points[kind] });
  return [
    ...juryPodium(jury).map((r) => award(r.presenterId, JURY_KIND[r.rank!])),
    ...viewersChoiceWinners(likes).map((r) => award(r.presenterId, 'viewers_choice')),
  ];
}

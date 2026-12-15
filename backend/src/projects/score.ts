import { DemoDayAwardKind, ProjectType } from '../generated/prisma/enums.js';

export interface ScoreInput {
  type: ProjectType;
  usersCount: number;
  revenueAmount: unknown;
  likeCount: number;
  deployed: boolean;
  /** Sum of the project's demo-day award points. */
  demoDayBonus?: number;
}

// Composite leaderboard score — weights are a product decision, tune here.
// Startups are judged on traction (users + revenue). Outsource projects are
// client work: the client owns the users, so only what the client paid counts.
//
// A startup dollar is far harder to earn than a client invoice, so startup
// revenue is multiplied before scoring: $1 from a startup counts as
// STARTUP_REVENUE_MULTIPLIER client dollars. Both types then share the same
// revenue weight, which keeps one leaderboard comparable across types.
const STARTUP_REVENUE_MULTIPLIER = 10;

export const SCORE_WEIGHTS: Record<ProjectType, {
  users: number;
  revenue: number;
  revenueMultiplier: number;
  like: number;
  deployed: number;
}> = {
  [ProjectType.startup]: { users: 15, revenue: 25, revenueMultiplier: STARTUP_REVENUE_MULTIPLIER, like: 2, deployed: 15 },
  [ProjectType.outsource]: { users: 0, revenue: 25, revenueMultiplier: 1, like: 2, deployed: 15 },
};

// Demo-day bonus points, added to the score when results are published.
// Copied onto each award row at publish time, so changing these later
// doesn't rewrite past results. For scale: deployed is worth 15, a like 2.
export const DEMO_DAY_AWARD_POINTS: Record<DemoDayAwardKind, number> = {
  [DemoDayAwardKind.jury_first]: 30,
  [DemoDayAwardKind.jury_second]: 20,
  [DemoDayAwardKind.jury_third]: 10,
  [DemoDayAwardKind.viewers_choice]: 15,
};

export function scoreOf(project: ScoreInput): number {
  const w = SCORE_WEIGHTS[project.type];
  const revenue = Number(project.revenueAmount) * w.revenueMultiplier;
  const raw =
    Math.log10(project.usersCount + 1) * w.users +
    Math.log10(revenue + 1) * w.revenue +
    project.likeCount * w.like +
    (project.deployed ? w.deployed : 0) +
    (project.demoDayBonus ?? 0);
  return Math.round(raw * 10) / 10;
}

export function withRanking<T extends { id: string }>(projects: (T & ScoreInput)[]) {
  const ranked = projects
    .map((p) => ({ ...p, score: scoreOf(p) }))
    .sort((a, b) => b.score - a.score);
  return ranked.map((p, index) => ({ ...p, rank: index + 1 }));
}

/** An award as shown on project cards and the project page. */
export interface ProjectAward {
  demoDayId: string;
  demoDayTitle: string;
  demoDayDate: Date;
  kind: DemoDayAwardKind;
  points: number;
}

/** Groups award rows by project and sums their points. */
export function awardsByProject(
  rows: { projectId: string; kind: DemoDayAwardKind; points: number; demoDay: { id: string; title: string; date: Date } }[],
): Map<string, { awards: ProjectAward[]; bonus: number }> {
  const byProject = new Map<string, { awards: ProjectAward[]; bonus: number }>();
  for (const r of rows) {
    const entry = byProject.get(r.projectId) ?? { awards: [], bonus: 0 };
    entry.awards.push({ demoDayId: r.demoDay.id, demoDayTitle: r.demoDay.title, demoDayDate: r.demoDay.date, kind: r.kind, points: r.points });
    entry.bonus += r.points;
    byProject.set(r.projectId, entry);
  }
  return byProject;
}

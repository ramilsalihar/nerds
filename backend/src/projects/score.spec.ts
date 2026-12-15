import { DemoDayAwardKind, ProjectType } from '../generated/prisma/enums.js';
import { DEMO_DAY_AWARD_POINTS, awardsByProject, scoreOf, withRanking } from './score.js';

const base = { type: ProjectType.startup, usersCount: 0, revenueAmount: 0, likeCount: 0, deployed: false };

describe('scoreOf with demo-day bonus', () => {
  it('is unchanged without awards', () => {
    const p = { ...base, likeCount: 3, deployed: true };
    expect(scoreOf(p)).toBe(3 * 2 + 15);
    expect(scoreOf({ ...p, demoDayBonus: 0 })).toBe(scoreOf(p));
  });

  it('adds the award points', () => {
    expect(scoreOf({ ...base, likeCount: 3, demoDayBonus: DEMO_DAY_AWARD_POINTS.jury_first })).toBe(6 + 30);
  });

  it('stacks several awards', () => {
    const bonus = DEMO_DAY_AWARD_POINTS.jury_first + DEMO_DAY_AWARD_POINTS.viewers_choice;
    expect(bonus).toBe(45);
    expect(scoreOf({ ...base, demoDayBonus: bonus })).toBe(45);
  });

  it('can move a project up the leaderboard', () => {
    const ranked = withRanking([
      { ...base, id: 'a', likeCount: 10 }, // 20
      { ...base, id: 'b', likeCount: 2, demoDayBonus: 20 }, // 24
    ]);
    expect(ranked.map((p) => [p.id, p.rank, p.score])).toEqual([
      ['b', 1, 24],
      ['a', 2, 20],
    ]);
  });
});

describe('awardsByProject', () => {
  const dd1 = { id: 'd1', title: 'Winter', date: new Date('2026-12-20') };
  const dd2 = { id: 'd2', title: 'Spring', date: new Date('2027-04-20') };

  it('groups awards per project across demo days and sums points', () => {
    const map = awardsByProject([
      { projectId: 'p1', kind: DemoDayAwardKind.jury_first, points: 30, demoDay: dd1 },
      { projectId: 'p1', kind: DemoDayAwardKind.viewers_choice, points: 15, demoDay: dd1 },
      { projectId: 'p1', kind: DemoDayAwardKind.jury_third, points: 10, demoDay: dd2 },
      { projectId: 'p2', kind: DemoDayAwardKind.jury_second, points: 20, demoDay: dd1 },
    ]);
    expect(map.get('p1')?.bonus).toBe(55);
    expect(map.get('p1')?.awards).toHaveLength(3);
    expect(map.get('p2')?.bonus).toBe(20);
    expect(map.get('p3')).toBeUndefined();
  });

  it('uses the points stored on the award, not the current constants', () => {
    const map = awardsByProject([{ projectId: 'p1', kind: DemoDayAwardKind.jury_first, points: 25, demoDay: dd1 }]);
    expect(map.get('p1')?.bonus).toBe(25);
  });
});

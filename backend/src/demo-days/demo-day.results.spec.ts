import { awardsFromResults, competitionRanks, juryPodium, rankJury, rankLikes, viewersChoiceWinners, type RankCriterion, type RankScore } from './demo-day.results.js';

const criteria: RankCriterion[] = [
  { id: 'product', weight: 50, maxScore: 10 },
  { id: 'pitch', weight: 30, maxScore: 10 },
  { id: 'traction', weight: 20, maxScore: 5 },
];

// Build scores from a compact table: presenter -> judge -> [product, pitch, traction]
function scores(table: Record<string, Record<string, (number | null)[]>>): RankScore[] {
  const out: RankScore[] = [];
  for (const [presenterId, byJudge] of Object.entries(table)) {
    for (const [judgeId, values] of Object.entries(byJudge)) {
      values.forEach((value, i) => {
        if (value !== null) out.push({ presenterId, judgeId, criterionId: criteria[i].id, value });
      });
    }
  }
  return out;
}

describe('competitionRanks', () => {
  it('shares ranks on ties and skips the next', () => {
    expect(competitionRanks([90, 80, 80, 70], (x) => x)).toEqual([1, 2, 2, 4]);
    expect(competitionRanks([5, 5, 5], (x) => x)).toEqual([1, 1, 1]);
    expect(competitionRanks([], (x: number) => x)).toEqual([]);
  });
});

describe('rankJury', () => {
  it('applies the weighted formula out of 100', () => {
    const [row] = rankJury(['a'], criteria, 1, scores({ a: { j1: [6, 5.5, 3.5] } }));
    // 6/10*50 + 5.5/10*30 + 3.5/5*20 = 30 + 16.5 + 14
    expect(row.juryScore).toBe(60.5);
    expect(row.rank).toBe(1);
    expect(row.complete).toBe(true);
    expect(row.missing).toBe(0);
  });

  it('averages each criterion over the judges who scored it', () => {
    const [row] = rankJury(['a'], criteria, 2, scores({ a: { j1: [8, 6, 4], j2: [6, 8, 2] } }));
    expect(row.criteria.map((c) => c.average)).toEqual([7, 7, 3]);
    // 7/10*50 + 7/10*30 + 3/5*20 = 35 + 21 + 12
    expect(row.juryScore).toBe(68);
  });

  it("keeps a judge's other scores when one cell is missing, and flags it incomplete", () => {
    const [row] = rankJury(['a'], criteria, 2, scores({ a: { j1: [8, 6, 4], j2: [6, null, 2] } }));
    expect(row.criteria.find((c) => c.criterionId === 'pitch')).toEqual({ criterionId: 'pitch', average: 6, count: 1 });
    expect(row.juryScore).toBe(35 + 18 + 12);
    expect(row.complete).toBe(false);
    expect(row.missing).toBe(1);
  });

  it('treats a criterion nobody scored as zero but still ranks the presenter', () => {
    const [row] = rankJury(['a'], criteria, 1, scores({ a: { j1: [10, null, null] } }));
    expect(row.juryScore).toBe(50);
    expect(row.criteria[1].average).toBeNull();
    expect(row.missing).toBe(2);
  });

  it('sorts best first, shares tied ranks, and breaks display ties by running order', () => {
    const rows = rankJury(
      ['a', 'b', 'c', 'd'],
      criteria,
      1,
      scores({ a: { j1: [5, 5, 2.5] }, b: { j1: [9, 9, 4.5] }, c: { j1: [5, 5, 2.5] }, d: { j1: [10, 10, 5] } }),
    );
    expect(rows.map((r) => [r.presenterId, r.rank, r.juryScore])).toEqual([
      ['d', 1, 100],
      ['b', 2, 90],
      ['a', 3, 50],
      ['c', 3, 50],
    ]);
  });

  it('lists presenters with no scores last, unranked, in running order', () => {
    const rows = rankJury(['a', 'b', 'c'], criteria, 1, scores({ b: { j1: [1, 1, 1] } }));
    expect(rows.map((r) => [r.presenterId, r.rank, r.juryScore, r.complete])).toEqual([
      ['b', 1, expect.any(Number), true],
      ['a', null, null, false],
      ['c', null, null, false],
    ]);
  });

  it('is never complete without judges', () => {
    const [row] = rankJury(['a'], criteria, 0, []);
    expect(row).toMatchObject({ rank: null, juryScore: null, complete: false, missing: 0 });
  });
});

describe('juryPodium', () => {
  it('takes places 1–3 including ties', () => {
    const rows = rankJury(
      ['a', 'b', 'c', 'd', 'e'],
      criteria,
      1,
      scores({ a: { j1: [10, 10, 5] }, b: { j1: [10, 10, 5] }, c: { j1: [8, 8, 4] }, d: { j1: [7, 7, 3] }, e: { j1: [1, 1, 1] } }),
    );
    expect(juryPodium(rows).map((r) => [r.presenterId, r.rank])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 3],
    ]);
  });

  it('ignores unscored presenters', () => {
    expect(juryPodium(rankJury(['a', 'b'], criteria, 1, []))).toEqual([]);
  });
});

describe('rankLikes / viewersChoiceWinners', () => {
  it('ranks by likes with shared ties', () => {
    const rows = rankLikes(['a', 'b', 'c', 'd'], new Map([['a', 3], ['b', 7], ['c', 7]]));
    expect(rows.map((r) => [r.presenterId, r.likes, r.rank])).toEqual([
      ['b', 7, 1],
      ['c', 7, 1],
      ['a', 3, 3],
      ['d', 0, 4],
    ]);
    expect(viewersChoiceWinners(rows).map((r) => r.presenterId)).toEqual(['b', 'c']);
  });

  it('has no winner when nobody liked anything', () => {
    expect(viewersChoiceWinners(rankLikes(['a', 'b'], new Map()))).toEqual([]);
  });
});

describe('awardsFromResults', () => {
  const points = { jury_first: 30, jury_second: 20, jury_third: 10, viewers_choice: 15 };
  const projectOf = new Map(['a', 'b', 'c', 'd'].map((id) => [id, `project-${id}`]));
  const jury = rankJury(
    ['a', 'b', 'c', 'd'],
    criteria,
    1,
    scores({ a: { j1: [10, 10, 5] }, b: { j1: [8, 8, 4] }, c: { j1: [6, 6, 3] }, d: { j1: [4, 4, 2] } }),
  );

  it('gives jury 1st–3rd and Viewer\'s Choice, with point values copied in', () => {
    const awards = awardsFromResults(jury, rankLikes(['a', 'b', 'c', 'd'], new Map([['d', 9]])), projectOf, points);
    expect(awards).toEqual([
      { projectId: 'project-a', kind: 'jury_first', points: 30 },
      { projectId: 'project-b', kind: 'jury_second', points: 20 },
      { projectId: 'project-c', kind: 'jury_third', points: 10 },
      { projectId: 'project-d', kind: 'viewers_choice', points: 15 },
    ]);
  });

  it('lets one project win jury and Viewer\'s Choice', () => {
    const awards = awardsFromResults(jury, rankLikes(['a', 'b'], new Map([['a', 4]])), projectOf, points);
    expect(awards.filter((a) => a.projectId === 'project-a').map((a) => a.kind)).toEqual(['jury_first', 'viewers_choice']);
  });

  it('gives every tied project the award', () => {
    const tied = rankJury(['a', 'b', 'c'], criteria, 1, scores({ a: { j1: [9, 9, 4] }, b: { j1: [9, 9, 4] }, c: { j1: [5, 5, 2] } }));
    const likes = rankLikes(['a', 'b', 'c'], new Map([['b', 3], ['c', 3]]));
    expect(awardsFromResults(tied, likes, projectOf, points).map((a) => [a.projectId, a.kind])).toEqual([
      ['project-a', 'jury_first'],
      ['project-b', 'jury_first'],
      ['project-c', 'jury_third'],
      ['project-b', 'viewers_choice'],
      ['project-c', 'viewers_choice'],
    ]);
  });

  it('gives nothing when nobody scored or liked', () => {
    expect(awardsFromResults(rankJury(['a'], criteria, 1, []), rankLikes(['a'], new Map()), projectOf, points)).toEqual([]);
  });
});

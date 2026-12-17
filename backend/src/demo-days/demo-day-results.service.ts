import { Injectable, NotFoundException } from '@nestjs/common';
import { DemoDayStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEMO_DAY_AWARD_POINTS } from '../projects/score.js';
import { awardsFromResults, rankJury, rankLikes } from './demo-day.results.js';
import { PRESENTER_INCLUDE, isAdmin, toPresenterView, type Viewer } from './presenter-view.js';

@Injectable()
export class DemoDayResultsService {
  constructor(private prisma: PrismaService) {}

  /** Jury ranking + Viewer's Choice. Public once results are published; admins any time. */
  async results(id: string, viewer?: Viewer) {
    const admin = isAdmin(viewer);
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id },
      include: {
        presenters: { orderBy: { position: 'asc' }, include: PRESENTER_INCLUDE },
        criteria: { orderBy: { position: 'asc' } },
        judges: { orderBy: { name: 'asc' }, select: { id: true, name: true } },
        _count: { select: { viewers: true } },
      },
    });
    if (!demoDay) throw new NotFoundException('Demo Day не найден');
    const published = demoDay.status === DemoDayStatus.results_published;
    if (!published && !admin) throw new NotFoundException('Результаты ещё не опубликованы' /* the results page matches this text */);

    const { scores, ranked, likes } = await this.compute(demoDay);

    return {
      demoDay: {
        id: demoDay.id,
        title: demoDay.title,
        date: demoDay.date,
        location: demoDay.location,
        status: demoDay.status,
      },
      published,
      presenters: demoDay.presenters.map(toPresenterView),
      criteria: demoDay.criteria.map(({ id: cid, name, description, weight, maxScore }) => ({ id: cid, name, description, weight, maxScore })),
      jury: ranked,
      viewersChoice: likes,
      viewerCount: demoDay._count.viewers,
      likeCount: likes.reduce((sum, r) => sum + r.likes, 0),
      // Who gave what stays with admins; the public sees averages and totals only.
      ...(admin
        ? {
            judges: demoDay.judges,
            scores: scores.map((s) => ({ presenterId: s.presenterId, judgeId: s.judgeId, criterionId: s.criterionId, value: s.value })),
            incompleteCount: ranked.filter((r) => !r.complete).length,
          }
        : {}),
    };
  }

  /** Presenters still missing jury scores. Publishing asks for confirmation while this is above 0. */
  async incompleteCount(id: string): Promise<number> {
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id },
      include: {
        presenters: { orderBy: { position: 'asc' }, select: { id: true } },
        criteria: { select: { id: true, weight: true, maxScore: true } },
        _count: { select: { judges: true } },
      },
    });
    if (!demoDay) throw new NotFoundException('Demo Day не найден');
    const scores = await this.loadScores(id);
    return rankJury(
      demoDay.presenters.map((p) => p.id),
      demoDay.criteria,
      demoDay._count.judges,
      scores,
    ).filter((r) => !r.complete).length;
  }

  /** The awards publishing would write right now: jury 1st–3rd and Viewer's Choice, ties included. */
  async awardsFor(id: string) {
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id },
      include: {
        presenters: { orderBy: { position: 'asc' }, select: { id: true, projectId: true } },
        criteria: { select: { id: true, weight: true, maxScore: true } },
        judges: { select: { id: true } },
      },
    });
    if (!demoDay) throw new NotFoundException('Demo Day не найден');
    const { ranked, likes } = await this.compute(demoDay);
    const projectOf = new Map(demoDay.presenters.map((p) => [p.id, p.projectId]));
    return awardsFromResults(ranked, likes, projectOf, DEMO_DAY_AWARD_POINTS);
  }

  private async compute(demoDay: {
    id: string;
    presenters: { id: string }[];
    criteria: { id: string; weight: number; maxScore: number }[];
    judges: { id: string }[];
  }) {
    const presenterIds = demoDay.presenters.map((p) => p.id);
    const [scores, likeGroups] = await Promise.all([
      this.loadScores(demoDay.id),
      this.prisma.demoDayLike.groupBy({
        by: ['presenterId'],
        where: { presenter: { demoDayId: demoDay.id } },
        _count: { _all: true },
      }),
    ]);
    const ranked = rankJury(presenterIds, demoDay.criteria, demoDay.judges.length, scores);
    const likes = rankLikes(presenterIds, new Map(likeGroups.map((g) => [g.presenterId, g._count._all])));
    return { scores, ranked, likes };
  }

  private async loadScores(demoDayId: string) {
    const rows = await this.prisma.demoDayScore.findMany({
      where: { presenter: { demoDayId } },
      select: { presenterId: true, judgeId: true, criterionId: true, value: true },
    });
    return rows.map((r) => ({ ...r, value: Number(r.value) }));
  }
}

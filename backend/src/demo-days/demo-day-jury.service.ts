import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { criteriaProblem, isLineupEditable, isValidScore } from './demo-day.rules.js';
import type { ReplaceCriteriaDto, UpsertScoreDto } from './dto/demo-day.dto.js';

@Injectable()
export class DemoDayJuryService {
  constructor(private prisma: PrismaService) {}

  // Everything the Jury and Scores tabs need, in one payload.
  async sheet(demoDayId: string) {
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id: demoDayId },
      select: {
        status: true,
        criteria: { orderBy: { position: 'asc' } },
        judges: { orderBy: { name: 'asc' }, select: { id: true, name: true } },
        presenters: { orderBy: { position: 'asc' }, select: { id: true } },
      },
    });
    if (!demoDay) throw new NotFoundException('Demo day not found');

    const scores = await this.prisma.demoDayScore.findMany({
      where: { presenter: { demoDayId } },
      select: { presenterId: true, judgeId: true, criterionId: true, value: true, updatedAt: true },
    });

    return {
      criteria: demoDay.criteria,
      judges: demoDay.judges,
      scores: scores.map((s) => ({ ...s, value: Number(s.value) })),
      // Weights can't change under existing scores, or totals would shift meaning.
      criteriaLocked: scores.length > 0 || !isLineupEditable(demoDay.status),
      scoresLocked: !isLineupEditable(demoDay.status),
    };
  }

  async replaceCriteria(demoDayId: string, dto: ReplaceCriteriaDto) {
    await this.assertEditable(demoDayId);
    const scored = await this.prisma.demoDayScore.count({ where: { presenter: { demoDayId } } });
    if (scored > 0) throw new ConflictException('Criteria are locked because scores have been entered.');

    const problem = criteriaProblem(dto.criteria);
    if (problem) throw new BadRequestException(problem);

    await this.prisma.$transaction([
      this.prisma.demoDayCriterion.deleteMany({ where: { demoDayId } }),
      this.prisma.demoDayCriterion.createMany({
        data: dto.criteria.map((c, i) => ({
          demoDayId,
          name: c.name.trim(),
          description: c.description?.trim() || null,
          weight: c.weight,
          maxScore: c.maxScore,
          position: i + 1,
        })),
      }),
    ]);
    return this.sheet(demoDayId);
  }

  async addJudge(demoDayId: string, rawName: string) {
    await this.assertEditable(demoDayId);
    const name = rawName.trim();
    if (!name) throw new BadRequestException('Enter the judge’s name');
    await this.uniqueJudgeName(() => this.prisma.demoDayJudge.create({ data: { demoDayId, name } }));
    return this.sheet(demoDayId);
  }

  async renameJudge(demoDayId: string, judgeId: string, rawName: string) {
    await this.assertEditable(demoDayId);
    await this.assertJudge(demoDayId, judgeId);
    const name = rawName.trim();
    if (!name) throw new BadRequestException('Enter the judge’s name');
    await this.uniqueJudgeName(() => this.prisma.demoDayJudge.update({ where: { id: judgeId }, data: { name } }));
    return this.sheet(demoDayId);
  }

  async removeJudge(demoDayId: string, judgeId: string) {
    await this.assertEditable(demoDayId);
    await this.assertJudge(demoDayId, judgeId);
    // Their scores go too (onDelete: Cascade).
    await this.prisma.demoDayJudge.delete({ where: { id: judgeId } });
    return this.sheet(demoDayId);
  }

  // One cell of the grid. value null clears the cell.
  async upsertScore(demoDayId: string, dto: UpsertScoreDto, adminId: string) {
    await this.assertEditable(demoDayId);
    const [presenter, judge, criterion] = await Promise.all([
      this.prisma.demoDayPresenter.findUnique({ where: { id: dto.presenterId }, select: { demoDayId: true } }),
      this.prisma.demoDayJudge.findUnique({ where: { id: dto.judgeId }, select: { demoDayId: true } }),
      this.prisma.demoDayCriterion.findUnique({ where: { id: dto.criterionId }, select: { demoDayId: true, maxScore: true, name: true } }),
    ]);
    if (presenter?.demoDayId !== demoDayId) throw new NotFoundException('Presenter not found');
    if (judge?.demoDayId !== demoDayId) throw new NotFoundException('Judge not found');
    if (!criterion || criterion.demoDayId !== demoDayId) throw new NotFoundException('Criterion not found');

    const key = { presenterId: dto.presenterId, judgeId: dto.judgeId, criterionId: dto.criterionId };

    if (dto.value === null) {
      await this.prisma.demoDayScore.deleteMany({ where: key });
      return { ...key, value: null };
    }
    if (!isValidScore(dto.value, criterion.maxScore)) {
      throw new BadRequestException(`${criterion.name}: enter 0 to ${criterion.maxScore}, in steps of 0.5`);
    }

    const saved = await this.prisma.demoDayScore.upsert({
      where: { presenterId_judgeId_criterionId: key },
      create: { ...key, value: dto.value, enteredById: adminId },
      update: { value: dto.value, enteredById: adminId },
      select: { presenterId: true, judgeId: true, criterionId: true, value: true, updatedAt: true },
    });
    return { ...saved, value: Number(saved.value) };
  }

  private async assertEditable(demoDayId: string) {
    const demoDay = await this.prisma.demoDay.findUnique({ where: { id: demoDayId }, select: { status: true } });
    if (!demoDay) throw new NotFoundException('Demo day not found');
    if (!isLineupEditable(demoDay.status)) {
      throw new BadRequestException('Results are published, so the jury sheet is locked. Unpublish results to change it.');
    }
  }

  private async assertJudge(demoDayId: string, judgeId: string) {
    const judge = await this.prisma.demoDayJudge.findUnique({ where: { id: judgeId }, select: { demoDayId: true } });
    if (!judge || judge.demoDayId !== demoDayId) throw new NotFoundException('Judge not found');
  }

  private async uniqueJudgeName(write: () => Promise<unknown>) {
    try {
      await write();
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('A judge with that name already exists');
      }
      throw err;
    }
  }
}

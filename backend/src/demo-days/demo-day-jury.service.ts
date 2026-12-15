import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  DEFAULT_CRITERIA,
  SCORE_MIN,
  STANDARD_RUBRIC,
  cleanRubric,
  criteriaProblem,
  isLineupEditable,
  isValidScore,
  rubricProblem,
  scoresToMove,
  type CriterionInput,
  type Rubric,
} from './demo-day.rules.js';
import type { ReplaceCriteriaDto, RubricDto, UpsertScoreDto } from './dto/demo-day.dto.js';

const asJson = (rubric: Rubric) => rubric as unknown as Prisma.InputJsonObject;

// Stored JSON is trusted (we wrote it), but tolerate older or partial shapes.
export function readRubric(value: Prisma.JsonValue | null): Rubric | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Partial<Rubric>;
  return {
    goal: typeof v.goal === 'string' ? v.goal : null,
    bands: Array.isArray(v.bands) ? v.bands : [],
    notes: Array.isArray(v.notes) ? v.notes : [],
    emphasis: typeof v.emphasis === 'string' ? v.emphasis : null,
  };
}

@Injectable()
export class DemoDayJuryService {
  constructor(private prisma: PrismaService) {}

  // Everything the Jury and Scores tabs need, in one payload.
  async sheet(demoDayId: string) {
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id: demoDayId },
      select: {
        status: true,
        rubric: true,
        criteria: { orderBy: { position: 'asc' } },
        judges: {
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            source: true,
            sessions: { select: { lastSeenAt: true } },
          },
        },
        presenters: { orderBy: { position: 'asc' }, select: { id: true } },
      },
    });
    if (!demoDay) throw new NotFoundException('Demo day not found');

    const [scores, notes] = await Promise.all([
      this.prisma.demoDayScore.findMany({
        where: { presenter: { demoDayId } },
        select: { presenterId: true, judgeId: true, criterionId: true, value: true, enteredByJudge: true, updatedAt: true },
      }),
      this.prisma.demoDayJudgeNote.findMany({
        where: { judge: { demoDayId } },
        select: { judgeId: true, presenterId: true, text: true },
      }),
    ]);

    return {
      rubric: readRubric(demoDay.rubric),
      criteria: demoDay.criteria,
      judges: demoDay.judges.map(({ sessions, ...j }) => ({
        ...j,
        devices: sessions.length,
        lastSeenAt: sessions.reduce<Date | null>((latest, s) => (!latest || s.lastSeenAt > latest ? s.lastSeenAt : latest), null),
      })),
      scores: scores.map((s) => ({ ...s, value: Number(s.value) })),
      // Judges' private comments: admins only, never on the results page.
      notes,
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

    await this.prisma.$transaction(this.criteriaWrites(demoDayId, dto.criteria));
    return this.sheet(demoDayId);
  }

  // Goal, score bands, notes and key point. Display only, so editable while scoring.
  async replaceRubric(demoDayId: string, dto: RubricDto) {
    await this.assertEditable(demoDayId);
    const rubric = cleanRubric(dto);
    const problem = rubricProblem(rubric);
    if (problem) throw new BadRequestException(problem);
    await this.prisma.demoDay.update({ where: { id: demoDayId }, data: { rubric: asJson(rubric) } });
    return this.sheet(demoDayId);
  }

  // Resets to the standard rubric. Criteria are replaced only while unlocked;
  // once scores exist, just the guidance text is loaded and the criteria stay.
  async loadStandardRubric(demoDayId: string) {
    await this.assertEditable(demoDayId);
    const scored = await this.prisma.demoDayScore.count({ where: { presenter: { demoDayId } } });
    const criteria: CriterionInput[] = DEFAULT_CRITERIA.map((c) => ({ ...c, maxScore: 10 }));
    await this.prisma.$transaction([
      ...(scored === 0 ? this.criteriaWrites(demoDayId, criteria) : []),
      this.prisma.demoDay.update({ where: { id: demoDayId }, data: { rubric: asJson(STANDARD_RUBRIC) } }),
    ]);
    return this.sheet(demoDayId);
  }

  private criteriaWrites(demoDayId: string, criteria: CriterionInput[]) {
    return [
      this.prisma.demoDayCriterion.deleteMany({ where: { demoDayId } }),
      this.prisma.demoDayCriterion.createMany({
        data: criteria.map((c, i) => ({
          demoDayId,
          name: c.name.trim(),
          description: c.description?.trim() || null,
          weight: c.weight,
          maxScore: c.maxScore,
          position: i + 1,
        })),
      }),
    ];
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

  // Folds a duplicate judge into another: scores fill the target's empty cells
  // (the target's own values win), notes likewise, and signed-in devices follow.
  async mergeJudge(demoDayId: string, sourceId: string, targetId: string) {
    await this.assertEditable(demoDayId);
    if (sourceId === targetId) throw new BadRequestException('Pick a different judge to merge into');
    await Promise.all([this.assertJudge(demoDayId, sourceId), this.assertJudge(demoDayId, targetId)]);

    await this.prisma.$transaction(async (tx) => {
      const [sourceScores, targetScores, sourceNotes, targetNotes] = await Promise.all([
        tx.demoDayScore.findMany({ where: { judgeId: sourceId } }),
        tx.demoDayScore.findMany({ where: { judgeId: targetId }, select: { presenterId: true, criterionId: true } }),
        tx.demoDayJudgeNote.findMany({ where: { judgeId: sourceId } }),
        tx.demoDayJudgeNote.findMany({ where: { judgeId: targetId }, select: { presenterId: true } }),
      ]);
      const moving = scoresToMove(sourceScores, targetScores);
      if (moving.length > 0) {
        await tx.demoDayScore.createMany({
          data: moving.map((s) => ({
            presenterId: s.presenterId,
            criterionId: s.criterionId,
            judgeId: targetId,
            value: s.value,
            enteredById: s.enteredById,
            enteredByJudge: s.enteredByJudge,
          })),
        });
      }
      const notedByTarget = new Set(targetNotes.map((n) => n.presenterId));
      const notes = sourceNotes.filter((n) => !notedByTarget.has(n.presenterId));
      if (notes.length > 0) {
        await tx.demoDayJudgeNote.createMany({ data: notes.map((n) => ({ judgeId: targetId, presenterId: n.presenterId, text: n.text })) });
      }
      await tx.demoDayJudgeSession.updateMany({ where: { judgeId: sourceId }, data: { judgeId: targetId } });
      // The rest of the source judge's scores and notes go with it (cascade).
      await tx.demoDayJudge.delete({ where: { id: sourceId } });
    });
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
      throw new BadRequestException(`${criterion.name}: enter a whole number from ${SCORE_MIN} to ${criterion.maxScore}`);
    }

    const saved = await this.prisma.demoDayScore.upsert({
      where: { presenterId_judgeId_criterionId: key },
      create: { ...key, value: dto.value, enteredById: adminId, enteredByJudge: false },
      update: { value: dto.value, enteredById: adminId, enteredByJudge: false },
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

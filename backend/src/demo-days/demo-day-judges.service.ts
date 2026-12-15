import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { JudgeSource } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readRubric } from './demo-day-jury.service.js';
import {
  JUDGE_NAME_MAX,
  JUDGE_NOTE_MAX,
  SCORE_MIN,
  canJudgeScore,
  isPubliclyVisible,
  isValidScore,
  judgeNameKey,
  juryCodeMatches,
} from './demo-day.rules.js';
import type { JoinJuryDto, JudgeNoteDto, JudgeScoreDto } from './dto/demo-day.dto.js';
import type { DemoDayJudgeContext } from './judge-token.js';
import { PRESENTER_INCLUDE, toPresenterView } from './presenter-view.js';
import { cleanViewerName, hashViewerToken, newViewerToken } from './viewer-token.js';

// The jury page: judges sign in through the secret jury link with a name and
// score for themselves. Messages are in Russian because the page is.
@Injectable()
export class DemoDayJudgesService {
  constructor(private prisma: PrismaService) {}

  async join(demoDayId: string, dto: JoinJuryDto) {
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id: demoDayId },
      select: { status: true, juryCode: true, judges: { select: { id: true, name: true } } },
    });
    if (!demoDay || !isPubliclyVisible(demoDay.status)) throw new NotFoundException('Демо-день не найден');
    if (!juryCodeMatches(demoDay.juryCode, dto.code)) {
      throw new ForbiddenException('Ссылка недействительна. Попросите у организатора новую.');
    }

    const name = cleanViewerName(dto.name).slice(0, JUDGE_NAME_MAX);
    if (!name) throw new BadRequestException('Введите ваше имя');

    // Same name (any case or spacing) continues the same sheet, e.g. on a second device.
    const key = judgeNameKey(name);
    let judge = demoDay.judges.find((j) => judgeNameKey(j.name) === key);
    if (!judge) {
      try {
        judge = await this.prisma.demoDayJudge.create({
          data: { demoDayId, name, source: JudgeSource.link },
          select: { id: true, name: true },
        });
      } catch (err) {
        // Two devices joined with the same new name at once: use the one that won.
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
        judge = await this.prisma.demoDayJudge.findUniqueOrThrow({
          where: { demoDayId_name: { demoDayId, name } },
          select: { id: true, name: true },
        });
      }
    }

    const token = newViewerToken();
    await this.prisma.demoDayJudgeSession.create({ data: { judgeId: judge.id, tokenHash: hashViewerToken(token) } });
    return { token, judge };
  }

  // Everything the jury page needs. Only this judge's own scores and notes.
  async me(judge: DemoDayJudgeContext) {
    const demoDay = await this.prisma.demoDay.findUniqueOrThrow({
      where: { id: judge.demoDayId },
      select: {
        id: true,
        title: true,
        date: true,
        location: true,
        status: true,
        currentPresenterId: true,
        rubric: true,
        criteria: { orderBy: { position: 'asc' }, select: { id: true, name: true, description: true, weight: true, maxScore: true } },
        presenters: { orderBy: { position: 'asc' }, include: PRESENTER_INCLUDE },
      },
    });
    const [scores, notes] = await Promise.all([
      this.prisma.demoDayScore.findMany({
        where: { judgeId: judge.judgeId },
        select: { presenterId: true, criterionId: true, value: true },
      }),
      this.prisma.demoDayJudgeNote.findMany({ where: { judgeId: judge.judgeId }, select: { presenterId: true, text: true } }),
    ]);
    const { rubric, criteria, presenters, ...event } = demoDay;
    return {
      judge: { id: judge.judgeId, name: judge.name },
      demoDay: event,
      rubric: readRubric(rubric),
      criteria,
      presenters: presenters.map(toPresenterView),
      scores: scores.map((s) => ({ ...s, value: Number(s.value) })),
      notes,
      editable: canJudgeScore(demoDay.status),
    };
  }

  // One score. value null clears it.
  async upsertScore(judge: DemoDayJudgeContext, dto: JudgeScoreDto) {
    await this.assertCanScore(judge.demoDayId);
    const [presenter, criterion] = await Promise.all([
      this.prisma.demoDayPresenter.findUnique({ where: { id: dto.presenterId }, select: { demoDayId: true } }),
      this.prisma.demoDayCriterion.findUnique({ where: { id: dto.criterionId }, select: { demoDayId: true, maxScore: true, name: true } }),
    ]);
    if (presenter?.demoDayId !== judge.demoDayId) throw new NotFoundException('Команда не найдена');
    if (!criterion || criterion.demoDayId !== judge.demoDayId) throw new NotFoundException('Критерий не найден');

    const key = { presenterId: dto.presenterId, judgeId: judge.judgeId, criterionId: dto.criterionId };
    if (dto.value === null) {
      await this.prisma.demoDayScore.deleteMany({ where: key });
      return { presenterId: dto.presenterId, criterionId: dto.criterionId, value: null };
    }
    if (!isValidScore(dto.value, criterion.maxScore)) {
      throw new BadRequestException(`${criterion.name}: поставьте целое число от ${SCORE_MIN} до ${criterion.maxScore}`);
    }
    const saved = await this.prisma.demoDayScore.upsert({
      where: { presenterId_judgeId_criterionId: key },
      create: { ...key, value: dto.value, enteredById: null, enteredByJudge: true },
      update: { value: dto.value, enteredById: null, enteredByJudge: true },
      select: { presenterId: true, criterionId: true, value: true },
    });
    return { ...saved, value: Number(saved.value) };
  }

  async upsertNote(judge: DemoDayJudgeContext, dto: JudgeNoteDto) {
    await this.assertCanScore(judge.demoDayId);
    const presenter = await this.prisma.demoDayPresenter.findUnique({ where: { id: dto.presenterId }, select: { demoDayId: true } });
    if (presenter?.demoDayId !== judge.demoDayId) throw new NotFoundException('Команда не найдена');

    const text = dto.text.trim().slice(0, JUDGE_NOTE_MAX);
    const key = { judgeId: judge.judgeId, presenterId: dto.presenterId };
    if (!text) {
      await this.prisma.demoDayJudgeNote.deleteMany({ where: key });
      return { presenterId: dto.presenterId, text: '' };
    }
    return this.prisma.demoDayJudgeNote.upsert({
      where: { judgeId_presenterId: key },
      create: { ...key, text },
      update: { text },
      select: { presenterId: true, text: true },
    });
  }

  async signOut(judge: DemoDayJudgeContext) {
    await this.prisma.demoDayJudgeSession.deleteMany({ where: { id: judge.sessionId } });
    return { ok: true };
  }

  private async assertCanScore(demoDayId: string) {
    const demoDay = await this.prisma.demoDay.findUniqueOrThrow({ where: { id: demoDayId }, select: { status: true } });
    if (!canJudgeScore(demoDay.status)) throw new BadRequestException('Итоги опубликованы — оценки закрыты.');
  }
}

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { DemoDayStatus, Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { plural } from '../common/plural.js';
import {
  DEFAULT_CRITERIA,
  allowedTransitions,
  canTransition,
  STANDARD_RUBRIC,
  generateJoinCode,
  generateJuryCode,
  isLikeCapEditable,
  isLineupEditable,
  isPermutationOf,
  isPubliclyVisible,
} from './demo-day.rules.js';
import type {
  AddPresenterDto,
  CreateDemoDayDto,
  ReorderPresentersDto,
  UpdateDemoDayDto,
  UpdatePresenterDto,
} from './dto/demo-day.dto.js';
import { PRESENTER_INCLUDE, isAdmin, toPresenterView, type Viewer } from './presenter-view.js';
import { DemoDayResultsService } from './demo-day-results.service.js';

// Same wording as the admin UI's status badges.
const STATUS_LABEL: Record<DemoDayStatus, string> = {
  draft: 'Черновик',
  published: 'Опубликован',
  voting_open: 'Голосование открыто',
  voting_closed: 'Голосование закрыто',
  results_published: 'Результаты опубликованы',
};

@Injectable()
export class DemoDaysService {
  constructor(
    private prisma: PrismaService,
    private results: DemoDayResultsService,
  ) {}

  findAll(viewer?: Viewer) {
    return this.prisma.demoDay.findMany({
      where: isAdmin(viewer) ? {} : { status: { not: DemoDayStatus.draft } },
      orderBy: { date: 'desc' },
      select: {
        id: true,
        title: true,
        date: true,
        location: true,
        status: true,
        _count: { select: { presenters: true } },
      },
    });
  }

  async findCurrent(viewer?: Viewer) {
    const latest = await this.prisma.demoDay.findFirst({
      where: { status: { not: DemoDayStatus.draft } },
      orderBy: { date: 'desc' },
      select: { id: true },
    });
    if (!latest) throw new NotFoundException('Demo Day пока нет');
    return this.findOne(latest.id, viewer);
  }

  async findOne(id: string, viewer?: Viewer) {
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id },
      include: {
        presenters: { orderBy: { position: 'asc' }, include: PRESENTER_INCLUDE },
        criteria: { orderBy: { position: 'asc' } },
      },
    });
    const admin = isAdmin(viewer);
    if (!demoDay || (!admin && !isPubliclyVisible(demoDay.status))) {
      throw new NotFoundException('Demo Day не найден');
    }

    // juryCode and rubric stay server-side here: the jury page has its own endpoints.
    // The rubric goes to admins through the jury sheet and to judges through the jury page.
    const { joinCode, juryCode, rubric: _rubric, criteria, presenters, ...rest } = demoDay;
    return {
      ...rest,
      presenters: presenters.map(toPresenterView),
      // The join code gates viewer sign-up, so only admins (who show the QR) get it.
      ...(admin ? { joinCode, juryCode, criteria, allowedTransitions: allowedTransitions(demoDay.status) } : {}),
    };
  }

  async create(dto: CreateDemoDayDto) {
    const demoDay = await this.withFreshCodes((joinCode) =>
      this.prisma.demoDay.create({
        data: {
          title: dto.title.trim(),
          date: new Date(dto.date),
          location: dto.location?.trim() || null,
          description: dto.description?.trim() || null,
          joinCode,
          juryCode: generateJuryCode(),
          rubric: STANDARD_RUBRIC as unknown as Prisma.InputJsonObject,
          criteria: {
            create: DEFAULT_CRITERIA.map((c, i) => ({ ...c, position: i + 1 })),
          },
        },
        select: { id: true },
      }),
    );
    return this.findOne(demoDay.id, { role: Role.admin });
  }

  async update(id: string, dto: UpdateDemoDayDto) {
    const demoDay = await this.assertExists(id);
    if (dto.maxLikesPerViewer !== undefined && dto.maxLikesPerViewer !== demoDay.maxLikesPerViewer && !isLikeCapEditable(demoDay.status)) {
      throw new BadRequestException('Лимит лайков можно менять только до открытия голосования');
    }
    await this.prisma.demoDay.update({
      where: { id },
      data: {
        title: dto.title?.trim(),
        date: dto.date ? new Date(dto.date) : undefined,
        location: dto.location === undefined ? undefined : dto.location.trim() || null,
        description: dto.description === undefined ? undefined : dto.description.trim() || null,
        maxLikesPerViewer: dto.maxLikesPerViewer,
      },
    });
    return this.findOne(id, { role: Role.admin });
  }

  async setStatus(id: string, status: DemoDayStatus, force = false) {
    const demoDay = await this.assertExists(id);
    if (!canTransition(demoDay.status, status)) {
      throw new BadRequestException(`Нельзя перевести Demo Day из статуса «${STATUS_LABEL[demoDay.status]}» в «${STATUS_LABEL[status]}»`);
    }
    if (status === DemoDayStatus.results_published && !force) {
      const incomplete = await this.results.incompleteCount(id);
      if (incomplete > 0) {
        const who = `${incomplete} ${plural(incomplete, ['команде', 'командам', 'командам'])}`;
        // A judge who signed in twice under different spellings leaves an empty
        // twin that makes every team incomplete; point the admin at the fix.
        const idle = await this.prisma.demoDayJudge.count({ where: { demoDayId: id, scores: { none: {} } } });
        const hint =
          idle === 0
            ? ''
            : ` У ${idle} ${plural(idle, ['судьи', 'судей', 'судей'])} пока нет ни одной оценки: если это дубликаты, удалите или объедините их на вкладке «Жюри».`;
        throw new ConflictException(`${who} не хватает оценок жюри.${hint}`);
      }
    }
    // Publishing writes the awards (leaderboard bonus); unpublishing deletes them.
    // Both happen in the same transaction as the status change.
    const publishing = status === DemoDayStatus.results_published;
    const unpublishing = demoDay.status === DemoDayStatus.results_published && !publishing;
    const awards = publishing ? await this.results.awardsFor(id) : [];
    await this.prisma.$transaction([
      ...(publishing || unpublishing ? [this.prisma.demoDayAward.deleteMany({ where: { demoDayId: id } })] : []),
      ...(awards.length ? [this.prisma.demoDayAward.createMany({ data: awards.map((a) => ({ ...a, demoDayId: id })) })] : []),
      // Pitches are over once results are out, so nobody stays "on stage".
      this.prisma.demoDay.update({ where: { id }, data: { status, ...(publishing ? { currentPresenterId: null } : {}) } }),
    ]);
    return this.findOne(id, { role: Role.admin });
  }

  /** Marks who is pitching now; null clears it (before the first pitch or after the last). */
  async setCurrentPresenter(id: string, presenterId: string | null) {
    const demoDay = await this.assertExists(id);
    if (!isLineupEditable(demoDay.status)) {
      throw new BadRequestException('Результаты опубликованы, поэтому на сцене никого нет. Сначала верните статус «Голосование закрыто».');
    }
    if (presenterId !== null) await this.assertPresenter(id, presenterId);
    await this.prisma.demoDay.update({ where: { id }, data: { currentPresenterId: presenterId } });
    return this.findOne(id, { role: Role.admin });
  }

  async regenerateJoinCode(id: string) {
    await this.assertExists(id);
    await this.withFreshCodes((joinCode) => this.prisma.demoDay.update({ where: { id }, data: { joinCode } }));
    return this.findOne(id, { role: Role.admin });
  }

  // A new jury link. Every judge device is signed out; judges keep their scores
  // and get back in with the new link and the same name.
  async regenerateJuryCode(id: string) {
    await this.assertExists(id);
    await this.withFreshCodes(() =>
      this.prisma.$transaction([
        this.prisma.demoDay.update({ where: { id }, data: { juryCode: generateJuryCode() } }),
        this.prisma.demoDayJudgeSession.deleteMany({ where: { judge: { demoDayId: id } } }),
      ]),
    );
    return this.findOne(id, { role: Role.admin });
  }

  async remove(id: string) {
    const demoDay = await this.assertExists(id);
    if (demoDay.status !== DemoDayStatus.draft) {
      throw new BadRequestException('Удалить можно только черновик. Сначала верните Demo Day в черновик.');
    }
    await this.prisma.demoDay.delete({ where: { id } });
    return { deleted: true };
  }

  async addPresenter(id: string, dto: AddPresenterDto) {
    await this.assertLineupEditable(id);
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId }, select: { id: true, studentId: true } });
    if (!project) throw new NotFoundException('Проект не найден');

    const last = await this.prisma.demoDayPresenter.findFirst({
      where: { demoDayId: id },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    try {
      await this.prisma.demoDayPresenter.create({
        data: {
          demoDayId: id,
          projectId: project.id,
          position: (last?.position ?? 0) + 1,
          students: { create: [{ studentId: project.studentId }] },
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Этот проект уже в порядке выступлений');
      }
      throw err;
    }
    return this.findOne(id, { role: Role.admin });
  }

  async updatePresenter(id: string, presenterId: string, dto: UpdatePresenterDto) {
    await this.assertLineupEditable(id);
    await this.assertPresenter(id, presenterId);

    if (dto.studentIds) {
      const ids = [...new Set(dto.studentIds)];
      const found = await this.prisma.user.count({ where: { id: { in: ids }, role: Role.student } });
      if (found !== ids.length) throw new BadRequestException('Все выступающие должны быть существующими студентами');
      await this.prisma.$transaction([
        this.prisma.demoDayPresenterStudent.deleteMany({ where: { presenterId } }),
        this.prisma.demoDayPresenterStudent.createMany({ data: ids.map((studentId) => ({ presenterId, studentId })) }),
      ]);
    }

    await this.prisma.demoDayPresenter.update({
      where: { id: presenterId },
      data: {
        photoUrl: dto.photoUrl === undefined ? undefined : dto.photoUrl || null,
        pitchNote: dto.pitchNote === undefined ? undefined : dto.pitchNote.trim() || null,
      },
    });
    return this.findOne(id, { role: Role.admin });
  }

  async reorderPresenters(id: string, dto: ReorderPresentersDto) {
    await this.assertLineupEditable(id);
    const existing = await this.prisma.demoDayPresenter.findMany({ where: { demoDayId: id }, select: { id: true } });
    if (!isPermutationOf(dto.presenterIds, existing.map((p) => p.id))) {
      throw new BadRequestException('Укажите всех выступающих этого Demo Day ровно по одному разу');
    }
    await this.writePositions(dto.presenterIds);
    return this.findOne(id, { role: Role.admin });
  }

  async removePresenter(id: string, presenterId: string) {
    await this.assertLineupEditable(id);
    await this.assertPresenter(id, presenterId);
    await this.prisma.demoDayPresenter.delete({ where: { id: presenterId } });

    // Close the gap so positions stay 1..n.
    const rest = await this.prisma.demoDayPresenter.findMany({
      where: { demoDayId: id },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    await this.writePositions(rest.map((p) => p.id));
    return this.findOne(id, { role: Role.admin });
  }

  // (demoDayId, position) is unique, so moving rows in place would collide.
  // Park everyone on negative positions first, then write the final order.
  private async writePositions(orderedIds: string[]) {
    await this.prisma.$transaction([
      ...orderedIds.map((pid, i) => this.prisma.demoDayPresenter.update({ where: { id: pid }, data: { position: -(i + 1) } })),
      ...orderedIds.map((pid, i) => this.prisma.demoDayPresenter.update({ where: { id: pid }, data: { position: i + 1 } })),
    ]);
  }

  // Join and jury codes are random; retry on the rare unique collision.
  // write() must draw any jury code itself, so each attempt gets a new one.
  private async withFreshCodes<T>(write: (joinCode: string) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await write(generateJoinCode());
      } catch (err) {
        const collision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002' &&
          /joinCode|juryCode/.test(JSON.stringify(err.meta ?? {}));
        if (!collision || attempt >= 4) throw err;
      }
    }
  }

  private async assertExists(id: string) {
    const demoDay = await this.prisma.demoDay.findUnique({ where: { id } });
    if (!demoDay) throw new NotFoundException('Demo Day не найден');
    return demoDay;
  }

  private async assertLineupEditable(id: string) {
    const demoDay = await this.assertExists(id);
    if (!isLineupEditable(demoDay.status)) {
      throw new BadRequestException('Результаты опубликованы. Верните статус «Голосование закрыто», чтобы изменить порядок выступлений.');
    }
    return demoDay;
  }

  private async assertPresenter(demoDayId: string, presenterId: string) {
    const presenter = await this.prisma.demoDayPresenter.findUnique({ where: { id: presenterId }, select: { demoDayId: true } });
    if (!presenter || presenter.demoDayId !== demoDayId) throw new NotFoundException('Выступающие не найдены');
  }
}

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { canJoin, canLike, isPubliclyVisible, joinCodeMatches } from './demo-day.rules.js';
import type { JoinDemoDayDto } from './dto/demo-day.dto.js';
import { cleanViewerName, hashViewerToken, newViewerToken, type DemoDayViewerContext } from './viewer-token.js';

@Injectable()
export class DemoDayViewersService {
  constructor(private prisma: PrismaService) {}

  async join(demoDayId: string, dto: JoinDemoDayDto) {
    const demoDay = await this.prisma.demoDay.findUnique({
      where: { id: demoDayId },
      select: { status: true, joinCode: true },
    });
    if (!demoDay || !isPubliclyVisible(demoDay.status)) throw new NotFoundException('Demo Day не найден');
    if (!joinCodeMatches(demoDay.joinCode, dto.code)) {
      throw new ForbiddenException('Неверный код. Проверьте код на большом экране.');
    }
    if (!canJoin(demoDay.status)) throw new BadRequestException('Голосование на этом Demo Day закрыто');

    const name = cleanViewerName(dto.name);
    if (!name) throw new BadRequestException('Введите ваше имя');

    const token = newViewerToken();
    const viewer = await this.prisma.demoDayViewer.create({
      data: { demoDayId, name, tokenHash: hashViewerToken(token) },
      select: { id: true, name: true },
    });
    return { token, viewer };
  }

  async me(viewer: DemoDayViewerContext) {
    const [demoDay, likes] = await Promise.all([
      this.prisma.demoDay.findUniqueOrThrow({ where: { id: viewer.demoDayId }, select: { status: true, maxLikesPerViewer: true } }),
      this.prisma.demoDayLike.findMany({ where: { viewerId: viewer.id }, select: { presenterId: true } }),
    ]);
    return {
      id: viewer.id,
      name: viewer.name,
      status: demoDay.status,
      maxLikes: demoDay.maxLikesPerViewer,
      likedPresenterIds: likes.map((l) => l.presenterId),
    };
  }

  async like(viewer: DemoDayViewerContext, presenterId: string) {
    await this.prisma.$transaction(async (tx) => {
      // Lock this viewer's row so two quick taps can't both pass the cap check.
      await tx.$queryRaw`SELECT id FROM "DemoDayViewer" WHERE id = ${viewer.id} FOR UPDATE`;

      const [demoDay, presenter] = await Promise.all([
        tx.demoDay.findUniqueOrThrow({ where: { id: viewer.demoDayId }, select: { status: true, maxLikesPerViewer: true } }),
        tx.demoDayPresenter.findUnique({ where: { id: presenterId }, select: { demoDayId: true } }),
      ]);
      if (!presenter || presenter.demoDayId !== viewer.demoDayId) throw new NotFoundException('Выступающие не найдены');
      if (!canLike(demoDay.status)) throw new BadRequestException('Голосование ещё не открыто');

      const existing = await tx.demoDayLike.findUnique({
        where: { viewerId_presenterId: { viewerId: viewer.id, presenterId } },
        select: { id: true },
      });
      if (existing) return; // already liked: nothing to do

      const used = await tx.demoDayLike.count({ where: { viewerId: viewer.id } });
      if (used >= demoDay.maxLikesPerViewer) {
        throw new ConflictException(`Вы использовали все лайки (${demoDay.maxLikesPerViewer}). Уберите один, чтобы выбрать другой проект.`);
      }
      await tx.demoDayLike.create({ data: { viewerId: viewer.id, presenterId } });
    });
    return this.me(viewer);
  }

  async unlike(viewer: DemoDayViewerContext, presenterId: string) {
    const demoDay = await this.prisma.demoDay.findUniqueOrThrow({ where: { id: viewer.demoDayId }, select: { status: true } });
    if (!canLike(demoDay.status)) throw new BadRequestException('Голосование ещё не открыто');
    await this.prisma.demoDayLike.deleteMany({ where: { viewerId: viewer.id, presenterId } });
    return this.me(viewer);
  }

  // Admin list. Names are visible here only, never on public pages.
  async list(demoDayId: string) {
    await this.assertDemoDay(demoDayId);
    const viewers = await this.prisma.demoDayViewer.findMany({
      where: { demoDayId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, createdAt: true, _count: { select: { likes: true } } },
    });
    return viewers.map(({ _count, ...v }) => ({ ...v, likeCount: _count.likes }));
  }

  async remove(demoDayId: string, viewerId: string) {
    const viewer = await this.prisma.demoDayViewer.findUnique({ where: { id: viewerId }, select: { demoDayId: true } });
    if (!viewer || viewer.demoDayId !== demoDayId) throw new NotFoundException('Зритель не найден');
    // Their likes go too (onDelete: Cascade).
    await this.prisma.demoDayViewer.delete({ where: { id: viewerId } });
    return { deleted: true };
  }

  private async assertDemoDay(id: string) {
    const exists = await this.prisma.demoDay.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFoundException('Demo Day не найден');
  }
}

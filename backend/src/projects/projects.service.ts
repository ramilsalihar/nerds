import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { ProjectType, Role } from '../generated/prisma/enums.js';
import type { CreateProjectDto } from './dto/create-project.dto.js';
import type { UpdateProjectDto } from './dto/update-project.dto.js';
import type { CreateCommentDto } from './dto/create-comment.dto.js';
import { awardsByProject, scoreOf, withRanking } from './score.js';

interface AuthenticatedUser {
  id: string;
  email: string;
  role: Role;
}

const STUDENT_SELECT = { select: { id: true, name: true, avatarUrl: true } };

type Awards = ReturnType<typeof awardsByProject>;

// Attaches a project's demo-day awards and the bonus they add to its score.
function withAwards<T extends { id: string }>(project: T, awards: Awards) {
  const entry = awards.get(project.id);
  return { ...project, demoDayAwards: entry?.awards ?? [], demoDayBonus: entry?.bonus ?? 0 };
}

// Fields only an admin may set. Students can report users and revenue, but
// deployment status is confirmed by an admin.
const ADMIN_ONLY_FIELDS = ['deployed'] as const;

function withoutAdminOnlyFields<T extends object>(dto: T, user: AuthenticatedUser): T {
  if (user.role === Role.admin) return dto;
  const copy = { ...dto } as Record<string, unknown>;
  for (const field of ADMIN_ONLY_FIELDS) delete copy[field];
  return copy as T;
}

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private uploads: UploadsService,
  ) {}

  async findAll() {
    const [projects, awards] = await Promise.all([
      this.prisma.project.findMany({
        include: { student: STUDENT_SELECT, _count: { select: { comments: true } } },
      }),
      this.loadAwards(),
    ]);
    return withRanking(projects.map((p) => withAwards(p, awards)));
  }

  async findOne(id: string) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: {
        student: STUDENT_SELECT,
        comments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!project) throw new NotFoundException('Project not found');
    const awards = await this.loadAwards();
    const withBonus = withAwards(project, awards);
    return { ...withBonus, score: scoreOf(withBonus), rank: await this.rankOf(id, awards) };
  }

  // Demo-day awards for every project; their points join the leaderboard score.
  private async loadAwards() {
    const rows = await this.prisma.demoDayAward.findMany({
      select: { projectId: true, kind: true, points: true, demoDay: { select: { id: true, title: true, date: true } } },
      orderBy: [{ demoDay: { date: 'desc' } }, { points: 'desc' }],
    });
    return awardsByProject(rows);
  }

  private async rankOf(id: string, awards: Awards): Promise<number | undefined> {
    const all = await this.prisma.project.findMany({
      select: {
        id: true,
        type: true,
        usersCount: true,
        revenueAmount: true,
        likeCount: true,
        deployed: true,
      },
    });
    return withRanking(all.map((p) => withAwards(p, awards))).find((p) => p.id === id)?.rank;
  }

  // Small public payload for link previews (Open Graph tags + share image).
  // Rank needs every project's score, so this ranks the whole set like findAll.
  async findShareSummary(id: string) {
    const awards = await this.loadAwards();
    const projects = await this.prisma.project.findMany({
      select: {
        id: true,
        title: true,
        description: true,
        imageUrls: true,
        type: true,
        deployed: true,
        likeCount: true,
        updatedAt: true,
        usersCount: true,
        revenueAmount: true,
        student: STUDENT_SELECT,
      },
    });
    const project = withRanking(projects.map((p) => withAwards(p, awards))).find((p) => p.id === id);
    if (!project) throw new NotFoundException('Project not found');
    return {
      id: project.id,
      title: project.title,
      description: project.description,
      imageUrl: project.imageUrls[0] ?? null,
      type: project.type,
      deployed: project.deployed,
      likeCount: project.likeCount,
      rank: project.rank,
      totalProjects: projects.length,
      updatedAt: project.updatedAt,
      student: project.student,
    };
  }

  create(input: CreateProjectDto, user: AuthenticatedUser) {
    const dto = withoutAdminOnlyFields(input, user);
    const studentId = user.role === Role.admin ? dto.studentId : user.id;
    if (!studentId) throw new BadRequestException('studentId is required');
    this.assertDeckUrl(dto.deckUrl);

    return this.prisma.project.create({
      data: {
        studentId,
        title: dto.title,
        description: dto.description,
        repoUrl: dto.repoUrl,
        liveUrl: dto.liveUrl,
        videoUrl: dto.videoUrl,
        imageUrls: dto.imageUrls ?? [],
        deckUrl: dto.deckUrl ?? null,
        type: dto.type ?? ProjectType.startup,
        deployed: dto.deployed ?? false,
        usersCount: dto.usersCount ?? 0,
        revenueAmount: dto.revenueAmount ?? 0,
      },
      include: { student: STUDENT_SELECT },
    });
  }

  async update(id: string, input: UpdateProjectDto, user: AuthenticatedUser) {
    const project = await this.assertExists(id);
    this.assertOwnership(project, user);
    const dto = withoutAdminOnlyFields(input, user);
    this.assertDeckUrl(dto.deckUrl);
    const updated = await this.prisma.project.update({
      where: { id },
      data: dto,
      include: { student: STUDENT_SELECT },
    });
    if (dto.imageUrls) {
      const kept = new Set(dto.imageUrls);
      await this.uploads.deleteImages(project.imageUrls.filter((url) => !kept.has(url)));
    }
    if (dto.deckUrl !== undefined && project.deckUrl && project.deckUrl !== dto.deckUrl) {
      await this.uploads.deleteImages([project.deckUrl]);
    }
    return updated;
  }

  async remove(id: string, user: AuthenticatedUser) {
    const project = await this.assertExists(id);
    this.assertOwnership(project, user);
    await this.prisma.$transaction([
      this.prisma.comment.deleteMany({ where: { projectId: id } }),
      this.prisma.like.deleteMany({ where: { projectId: id } }),
      this.prisma.project.delete({ where: { id } }),
    ]);
    await this.uploads.deleteImages(project.deckUrl ? [...project.imageUrls, project.deckUrl] : project.imageUrls);
    return { id };
  }

  // Decks must be PDFs uploaded through /uploads/deck, never an arbitrary link.
  private assertDeckUrl(deckUrl: string | null | undefined) {
    if (deckUrl && !this.uploads.isOurDeckUrl(deckUrl)) {
      throw new BadRequestException('Upload the pitch deck as a PDF file.');
    }
  }

  private assertOwnership(project: { studentId: string }, user: AuthenticatedUser) {
    if (user.role !== Role.admin && project.studentId !== user.id) {
      throw new ForbiddenException('You can only manage your own project');
    }
  }

  async getLikeStatus(projectId: string, user: AuthenticatedUser) {
    await this.assertExists(projectId);
    const like = await this.prisma.like.findUnique({
      where: { projectId_userId: { projectId, userId: user.id } },
      select: { id: true },
    });
    return { liked: !!like };
  }

  async toggleLike(projectId: string, user: AuthenticatedUser) {
    const target = await this.prisma.project.findUnique({ where: { id: projectId }, select: { studentId: true } });
    if (!target) throw new NotFoundException('Project not found');
    if (target.studentId === user.id) throw new ForbiddenException("You can't like your own project");

    const existing = await this.prisma.like.findUnique({
      where: { projectId_userId: { projectId, userId: user.id } },
    });

    try {
      if (existing) {
        const [, project] = await this.prisma.$transaction([
          this.prisma.like.delete({ where: { id: existing.id } }),
          this.prisma.project.update({ where: { id: projectId }, data: { likeCount: { decrement: 1 } } }),
        ]);
        return { liked: false, likeCount: project.likeCount };
      }

      const [, project] = await this.prisma.$transaction([
        this.prisma.like.create({ data: { projectId, userId: user.id } }),
        this.prisma.project.update({ where: { id: projectId }, data: { likeCount: { increment: 1 } } }),
      ]);
      return { liked: true, likeCount: project.likeCount };
    } catch (err) {
      // A concurrent request from the same user already created/deleted the like.
      // The unique (projectId, userId) index kept the count right; report current state.
      if ((err as { code?: string }).code === 'P2002' || (err as { code?: string }).code === 'P2025') {
        const [like, project] = await Promise.all([
          this.prisma.like.findUnique({ where: { projectId_userId: { projectId, userId: user.id } }, select: { id: true } }),
          this.prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { likeCount: true } }),
        ]);
        return { liked: !!like, likeCount: project.likeCount };
      }
      throw err;
    }
  }

  async addComment(projectId: string, dto: CreateCommentDto, user: AuthenticatedUser) {
    await this.assertExists(projectId);
    const author = await this.prisma.user.findUnique({ where: { id: user.id }, select: { name: true } });
    if (!author) throw new UnauthorizedException();
    return this.prisma.comment.create({
      data: { projectId, authorId: user.id, authorName: author.name, body: dto.body },
    });
  }

  listComments(projectId: string) {
    return this.prisma.comment.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } });
  }

  private async assertExists(id: string) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }
}

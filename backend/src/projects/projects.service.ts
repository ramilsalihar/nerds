import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { ProjectType, Role } from '../generated/prisma/enums.js';
import type { CreateProjectDto } from './dto/create-project.dto.js';
import type { UpdateProjectDto } from './dto/update-project.dto.js';
import type { CreateCommentDto } from './dto/create-comment.dto.js';

interface AuthenticatedUser {
  id: string;
  email: string;
  role: Role;
}

const STUDENT_SELECT = { select: { id: true, name: true, avatarUrl: true } };

interface ScoreInput {
  type: ProjectType;
  usersCount: number;
  revenueAmount: unknown;
  likeCount: number;
  deployed: boolean;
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

const SCORE_WEIGHTS: Record<ProjectType, {
  users: number;
  revenue: number;
  revenueMultiplier: number;
  like: number;
  deployed: number;
}> = {
  [ProjectType.startup]: { users: 15, revenue: 25, revenueMultiplier: STARTUP_REVENUE_MULTIPLIER, like: 2, deployed: 15 },
  [ProjectType.outsource]: { users: 0, revenue: 25, revenueMultiplier: 1, like: 2, deployed: 15 },
};

function scoreOf(project: ScoreInput): number {
  const w = SCORE_WEIGHTS[project.type];
  const revenue = Number(project.revenueAmount) * w.revenueMultiplier;
  const raw =
    Math.log10(project.usersCount + 1) * w.users +
    Math.log10(revenue + 1) * w.revenue +
    project.likeCount * w.like +
    (project.deployed ? w.deployed : 0);
  return Math.round(raw * 10) / 10;
}

function withRanking<T extends { id: string }>(
  projects: (T & ScoreInput)[],
) {
  const ranked = projects
    .map((p) => ({ ...p, score: scoreOf(p) }))
    .sort((a, b) => b.score - a.score);
  return ranked.map((p, index) => ({ ...p, rank: index + 1 }));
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
    const projects = await this.prisma.project.findMany({
      include: { student: STUDENT_SELECT, _count: { select: { comments: true } } },
    });
    return withRanking(projects);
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
    return { ...project, score: scoreOf(project), rank: await this.rankOf(id) };
  }

  private async rankOf(id: string): Promise<number | undefined> {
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
    return withRanking(all).find((p) => p.id === id)?.rank;
  }

  // Small public payload for link previews (Open Graph tags + share image).
  // Rank needs every project's score, so this ranks the whole set like findAll.
  async findShareSummary(id: string) {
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
    const project = withRanking(projects).find((p) => p.id === id);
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

    return this.prisma.project.create({
      data: {
        studentId,
        title: dto.title,
        description: dto.description,
        repoUrl: dto.repoUrl,
        liveUrl: dto.liveUrl,
        videoUrl: dto.videoUrl,
        imageUrls: dto.imageUrls ?? [],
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
    const updated = await this.prisma.project.update({
      where: { id },
      data: dto,
      include: { student: STUDENT_SELECT },
    });
    if (dto.imageUrls) {
      const kept = new Set(dto.imageUrls);
      await this.uploads.deleteImages(project.imageUrls.filter((url) => !kept.has(url)));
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
    await this.uploads.deleteImages(project.imageUrls);
    return { id };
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

import { createHash, randomBytes } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';

export const VIEWER_TOKEN_HEADER = 'x-viewer-token';

export interface DemoDayViewerContext {
  id: string;
  demoDayId: string;
  name: string;
}

type ViewerRequest = Request & { demoDayViewer?: DemoDayViewerContext };

export function newViewerToken(): string {
  return randomBytes(32).toString('base64url');
}

// Only the hash is stored, so a database leak doesn't hand out live tokens.
export function hashViewerToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Names are shown to admins only, but still keep them to one tidy line.
export function cleanViewerName(raw: string): string {
  return raw
    .replace(/\s+/g, ' ') // line breaks and tabs become spaces first…
    .replace(/\p{Cc}/gu, '') // …then any other control characters go
    .replace(/ {2,}/g, ' ')
    .trim();
}

// Resolves X-Viewer-Token to a viewer of the demo day in the :id route param.
@Injectable()
export class ViewerTokenGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ViewerRequest>();
    const token = req.header(VIEWER_TOKEN_HEADER);
    if (!token) throw new UnauthorizedException('Сначала присоединитесь к Demo Day');

    const viewer = await this.prisma.demoDayViewer.findUnique({
      where: { tokenHash: hashViewerToken(token) },
      select: { id: true, demoDayId: true, name: true },
    });
    // A token from another demo day is treated as no token at all.
    if (!viewer || viewer.demoDayId !== req.params.id) {
      throw new UnauthorizedException('Сначала присоединитесь к Demo Day');
    }
    req.demoDayViewer = viewer;
    return true;
  }
}

export const CurrentViewer = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<ViewerRequest>().demoDayViewer;
});

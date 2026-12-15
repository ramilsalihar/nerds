import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashViewerToken } from './viewer-token.js';

export const JUDGE_TOKEN_HEADER = 'x-judge-token';

export interface DemoDayJudgeContext {
  judgeId: string;
  sessionId: string;
  demoDayId: string;
  name: string;
}

type JudgeRequest = Request & { demoDayJudge?: DemoDayJudgeContext };

// lastSeenAt is for the admin's "last active" column; a minute is precise enough
// and spares a write on every autosave.
const SEEN_EVERY_MS = 60_000;

// Resolves X-Judge-Token to a judge of the demo day in the :id route param.
// Tokens are hashed like viewer tokens; the same helpers make and hash them.
@Injectable()
export class JudgeTokenGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<JudgeRequest>();
    const token = req.header(JUDGE_TOKEN_HEADER);
    if (!token) throw new UnauthorizedException('Войдите по ссылке для жюри');

    const session = await this.prisma.demoDayJudgeSession.findUnique({
      where: { tokenHash: hashViewerToken(token) },
      select: { id: true, lastSeenAt: true, judge: { select: { id: true, demoDayId: true, name: true } } },
    });
    // A token from another demo day is treated as no token at all.
    if (!session || session.judge.demoDayId !== req.params.id) {
      throw new UnauthorizedException('Войдите по ссылке для жюри');
    }
    if (Date.now() - session.lastSeenAt.getTime() > SEEN_EVERY_MS) {
      await this.prisma.demoDayJudgeSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    }
    req.demoDayJudge = {
      judgeId: session.judge.id,
      sessionId: session.id,
      demoDayId: session.judge.demoDayId,
      name: session.judge.name,
    };
    return true;
  }
}

export const CurrentJudge = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<JudgeRequest>().demoDayJudge;
});

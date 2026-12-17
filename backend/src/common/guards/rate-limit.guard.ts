import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

interface RateLimitOptions {
  // Bucket name, so different routes don't share a counter.
  key: string;
  limit: number;
  windowMs: number;
}

const RATE_LIMIT_KEY = 'rateLimit';
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

// Fixed-window counter per client IP, kept in memory. Enough for one API
// instance; move to Redis if the backend ever runs on several.
//
// At a demo day the whole audience can share one venue Wi-Fi IP, so limits
// must be generous: they stop scripts, not a busy room.
@Injectable()
export class RateLimitGuard implements CanActivate {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = 0;

  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.get<RateLimitOptions | undefined>(RATE_LIMIT_KEY, context.getHandler());
    if (!options) return true;

    const now = Date.now();
    this.sweep(now);

    const req = context.switchToHttp().getRequest<Request>();
    const bucket = `${options.key}:${req.ip ?? 'unknown'}`;
    const entry = this.hits.get(bucket);

    if (!entry || entry.resetAt <= now) {
      this.hits.set(bucket, { count: 1, resetAt: now + options.windowMs });
      return true;
    }
    entry.count += 1;
    if (entry.count > options.limit) {
      throw new HttpException('Слишком много запросов. Подождите немного и попробуйте снова.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  // Drop expired windows now and then so the map doesn't grow forever.
  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [bucket, entry] of this.hits) {
      if (entry.resetAt <= now) this.hits.delete(bucket);
    }
  }
}

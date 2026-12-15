import { Module } from '@nestjs/common';
import { DemoDaysController } from './demo-days.controller.js';
import { DemoDaysService } from './demo-days.service.js';
import { DemoDayViewersService } from './demo-day-viewers.service.js';
import { RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ViewerTokenGuard } from './viewer-token.js';

@Module({
  controllers: [DemoDaysController],
  providers: [DemoDaysService, DemoDayViewersService, ViewerTokenGuard, RateLimitGuard],
})
export class DemoDaysModule {}

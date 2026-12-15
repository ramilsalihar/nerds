import { Module } from '@nestjs/common';
import { DemoDaysController } from './demo-days.controller.js';
import { DemoDaysService } from './demo-days.service.js';
import { DemoDayResultsService } from './demo-day-results.service.js';
import { DemoDayViewersService } from './demo-day-viewers.service.js';
import { DemoDayJuryService } from './demo-day-jury.service.js';
import { RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ViewerTokenGuard } from './viewer-token.js';
import { DemoDayJudgesService } from './demo-day-judges.service.js';
import { JudgeTokenGuard } from './judge-token.js';

@Module({
  controllers: [DemoDaysController],
  providers: [DemoDaysService, DemoDayResultsService, DemoDayViewersService, DemoDayJuryService, DemoDayJudgesService, ViewerTokenGuard, JudgeTokenGuard, RateLimitGuard],
})
export class DemoDaysModule {}

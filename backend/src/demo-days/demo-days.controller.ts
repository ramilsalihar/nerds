import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Role } from '../generated/prisma/enums.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { DemoDaysService } from './demo-days.service.js';
import { DemoDayResultsService } from './demo-day-results.service.js';
import type { Viewer } from './presenter-view.js';
import { DemoDayViewersService } from './demo-day-viewers.service.js';
import { DemoDayJuryService } from './demo-day-jury.service.js';
import { CurrentViewer, ViewerTokenGuard, type DemoDayViewerContext } from './viewer-token.js';
import { DemoDayJudgesService } from './demo-day-judges.service.js';
import { CurrentJudge, JudgeTokenGuard, type DemoDayJudgeContext } from './judge-token.js';
import {
  AddPresenterDto,
  CreateDemoDayDto,
  JoinDemoDayDto,
  JoinJuryDto,
  JudgeNoteDto,
  JudgeScoreDto,
  MergeJudgeDto,
  JudgeDto,
  ReplaceCriteriaDto,
  RubricDto,
  UpsertScoreDto,
  ReorderPresentersDto,
  SetCurrentPresenterDto,
  SetDemoDayStatusDto,
  UpdateDemoDayDto,
  UpdatePresenterDto,
} from './dto/demo-day.dto.js';

@Controller('demo-days')
export class DemoDaysController {
  constructor(
    private demoDays: DemoDaysService,
    private viewers: DemoDayViewersService,
    private jury: DemoDayJuryService,
    private results: DemoDayResultsService,
    private judges: DemoDayJudgesService,
  ) {}

  // Public. Admins also see drafts.
  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  findAll(@CurrentUser() user?: Viewer) {
    return this.demoDays.findAll(user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('current')
  findCurrent(@CurrentUser() user?: Viewer) {
    return this.demoDays.findCurrent(user);
  }

  // Public once results are published; admins can preview any time.
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id/results')
  getResults(@Param('id') id: string, @CurrentUser() user?: Viewer) {
    return this.results.results(id, user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user?: Viewer) {
    return this.demoDays.findOne(id, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Post()
  create(@Body() dto: CreateDemoDayDto) {
    return this.demoDays.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateDemoDayDto) {
    return this.demoDays.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Patch(':id/status')
  setStatus(@Param('id') id: string, @Body() dto: SetDemoDayStatusDto) {
    return this.demoDays.setStatus(id, dto.status, dto.force);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Put(':id/current-presenter')
  setCurrentPresenter(@Param('id') id: string, @Body() dto: SetCurrentPresenterDto) {
    return this.demoDays.setCurrentPresenter(id, dto.presenterId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Post(':id/jury-code')
  regenerateJuryCode(@Param('id') id: string) {
    return this.demoDays.regenerateJuryCode(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Post(':id/join-code')
  regenerateJoinCode(@Param('id') id: string) {
    return this.demoDays.regenerateJoinCode(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.demoDays.remove(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Post(':id/presenters')
  addPresenter(@Param('id') id: string, @Body() dto: AddPresenterDto) {
    return this.demoDays.addPresenter(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Put(':id/presenters/order')
  reorderPresenters(@Param('id') id: string, @Body() dto: ReorderPresentersDto) {
    return this.demoDays.reorderPresenters(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Patch(':id/presenters/:presenterId')
  updatePresenter(@Param('id') id: string, @Param('presenterId') presenterId: string, @Body() dto: UpdatePresenterDto) {
    return this.demoDays.updatePresenter(id, presenterId, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Delete(':id/presenters/:presenterId')
  removePresenter(@Param('id') id: string, @Param('presenterId') presenterId: string) {
    return this.demoDays.removePresenter(id, presenterId);
  }

  // ---- Guest viewers (no account) ------------------------------------------

  @UseGuards(RateLimitGuard)
  @RateLimit({ key: 'demo-day-join', limit: 60, windowMs: 60_000 })
  @Post(':id/viewers')
  join(@Param('id') id: string, @Body() dto: JoinDemoDayDto) {
    return this.viewers.join(id, dto);
  }

  @UseGuards(ViewerTokenGuard)
  @Get(':id/viewers/me')
  me(@CurrentViewer() viewer: DemoDayViewerContext) {
    return this.viewers.me(viewer);
  }

  @UseGuards(RateLimitGuard, ViewerTokenGuard)
  @RateLimit({ key: 'demo-day-like', limit: 600, windowMs: 60_000 })
  @Put(':id/presenters/:presenterId/like')
  like(@CurrentViewer() viewer: DemoDayViewerContext, @Param('presenterId') presenterId: string) {
    return this.viewers.like(viewer, presenterId);
  }

  @UseGuards(RateLimitGuard, ViewerTokenGuard)
  @RateLimit({ key: 'demo-day-like', limit: 600, windowMs: 60_000 })
  @Delete(':id/presenters/:presenterId/like')
  unlike(@CurrentViewer() viewer: DemoDayViewerContext, @Param('presenterId') presenterId: string) {
    return this.viewers.unlike(viewer, presenterId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Get(':id/viewers')
  listViewers(@Param('id') id: string) {
    return this.viewers.list(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Delete(':id/viewers/:viewerId')
  removeViewer(@Param('id') id: string, @Param('viewerId') viewerId: string) {
    return this.viewers.remove(id, viewerId);
  }

  // ---- Jury page (judges sign in with the jury link and a name) -------------

  @UseGuards(RateLimitGuard)
  @RateLimit({ key: 'demo-day-jury-join', limit: 30, windowMs: 60_000 })
  @Post(':id/jury/join')
  joinJury(@Param('id') id: string, @Body() dto: JoinJuryDto) {
    return this.judges.join(id, dto);
  }

  @UseGuards(JudgeTokenGuard)
  @Get(':id/jury/me')
  judgeMe(@CurrentJudge() judge: DemoDayJudgeContext) {
    return this.judges.me(judge);
  }

  @UseGuards(RateLimitGuard, JudgeTokenGuard)
  @RateLimit({ key: 'demo-day-jury-score', limit: 600, windowMs: 60_000 })
  @Put(':id/jury/me/scores')
  judgeScore(@CurrentJudge() judge: DemoDayJudgeContext, @Body() dto: JudgeScoreDto) {
    return this.judges.upsertScore(judge, dto);
  }

  @UseGuards(RateLimitGuard, JudgeTokenGuard)
  @RateLimit({ key: 'demo-day-jury-score', limit: 600, windowMs: 60_000 })
  @Put(':id/jury/me/notes')
  judgeNote(@CurrentJudge() judge: DemoDayJudgeContext, @Body() dto: JudgeNoteDto) {
    return this.judges.upsertNote(judge, dto);
  }

  @UseGuards(JudgeTokenGuard)
  @Post(':id/jury/me/sign-out')
  judgeSignOut(@CurrentJudge() judge: DemoDayJudgeContext) {
    return this.judges.signOut(judge);
  }

  // ---- Jury admin (criteria, rubric, judges; admins can enter scores too) ----

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Get(':id/jury')
  jurySheet(@Param('id') id: string) {
    return this.jury.sheet(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Put(':id/criteria')
  replaceCriteria(@Param('id') id: string, @Body() dto: ReplaceCriteriaDto) {
    return this.jury.replaceCriteria(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Put(':id/rubric')
  replaceRubric(@Param('id') id: string, @Body() dto: RubricDto) {
    return this.jury.replaceRubric(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Post(':id/rubric/standard')
  loadStandardRubric(@Param('id') id: string) {
    return this.jury.loadStandardRubric(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Post(':id/judges')
  addJudge(@Param('id') id: string, @Body() dto: JudgeDto) {
    return this.jury.addJudge(id, dto.name);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Patch(':id/judges/:judgeId')
  renameJudge(@Param('id') id: string, @Param('judgeId') judgeId: string, @Body() dto: JudgeDto) {
    return this.jury.renameJudge(id, judgeId, dto.name);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Post(':id/judges/:judgeId/merge')
  mergeJudge(@Param('id') id: string, @Param('judgeId') judgeId: string, @Body() dto: MergeJudgeDto) {
    return this.jury.mergeJudge(id, judgeId, dto.intoJudgeId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Delete(':id/judges/:judgeId')
  removeJudge(@Param('id') id: string, @Param('judgeId') judgeId: string) {
    return this.jury.removeJudge(id, judgeId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  @Put(':id/scores')
  upsertScore(@Param('id') id: string, @Body() dto: UpsertScoreDto, @CurrentUser() user: { id: string }) {
    return this.jury.upsertScore(id, dto, user.id);
  }
}

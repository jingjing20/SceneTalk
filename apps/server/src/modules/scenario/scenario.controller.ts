import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { LearningPathStatus } from '@prisma/client';
import { Response } from 'express';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ScenarioPreset } from './scenario-presets';
import {
  CreateScenarioResult,
  LearningPathDetail,
  RegeneratePathResult,
  ScenarioDetailResponse,
  ScenarioListItem,
  ScenarioService,
} from './scenario.service';

@Controller('scenarios')
@UseGuards(JwtAuthGuard)
export class ScenarioController {
  constructor(private readonly scenarioService: ScenarioService) {}

  @Get('presets')
  listPresets(): readonly ScenarioPreset[] {
    return this.scenarioService.listPresets();
  }

  @Get()
  listScenarios(@CurrentUser() user: AuthUser): Promise<ScenarioListItem[]> {
    return this.scenarioService.listScenarios(user.userId);
  }

  @Post()
  async createScenario(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateScenarioResult> {
    const result = await this.scenarioService.createScenario(user.userId, body);
    res.status(
      result.status === LearningPathStatus.succeeded
        ? HttpStatus.CREATED
        : HttpStatus.ACCEPTED,
    );
    return result;
  }

  @Get(':scenarioId')
  getScenarioDetail(
    @CurrentUser() user: AuthUser,
    @Param('scenarioId') scenarioId: string,
  ): Promise<ScenarioDetailResponse> {
    return this.scenarioService.getScenarioDetail(user.userId, scenarioId);
  }

  @Post(':scenarioId/paths/regenerate')
  @HttpCode(HttpStatus.ACCEPTED)
  regeneratePath(
    @CurrentUser() user: AuthUser,
    @Param('scenarioId') scenarioId: string,
    @Body() body: unknown,
  ): Promise<RegeneratePathResult> {
    return this.scenarioService.regeneratePath(user.userId, scenarioId, body);
  }

  @Patch(':scenarioId/paths/:pathId')
  patchPath(
    @CurrentUser() user: AuthUser,
    @Param('scenarioId') scenarioId: string,
    @Param('pathId') pathId: string,
    @Body() body: unknown,
  ): Promise<LearningPathDetail> {
    return this.scenarioService.patchPath(user.userId, scenarioId, pathId, body);
  }

  @Delete(':scenarioId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteScenario(
    @CurrentUser() user: AuthUser,
    @Param('scenarioId') scenarioId: string,
  ): Promise<void> {
    return this.scenarioService.deleteScenario(user.userId, scenarioId);
  }
}

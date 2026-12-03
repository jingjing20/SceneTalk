import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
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
  @HttpCode(HttpStatus.ACCEPTED)
  createScenario(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<CreateScenarioResult> {
    return this.scenarioService.createScenario(user.userId, body);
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
}

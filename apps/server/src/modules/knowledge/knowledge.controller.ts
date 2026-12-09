import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  KnowledgeDetailResponse,
  KnowledgeErrorListResponse,
  KnowledgeListResponse,
  KnowledgeService,
} from './knowledge.service';

@Controller('knowledge')
@UseGuards(JwtAuthGuard)
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Get('items')
  listItems(
    @CurrentUser() user: AuthUser,
    @Query() query: Record<string, unknown>,
  ): Promise<KnowledgeListResponse> {
    return this.knowledgeService.listItems(user.userId, query);
  }

  @Get('items/:knowledgeItemId')
  getItemDetail(
    @CurrentUser() user: AuthUser,
    @Param('knowledgeItemId') knowledgeItemId: string,
  ): Promise<KnowledgeDetailResponse> {
    return this.knowledgeService.getItemDetail(user.userId, knowledgeItemId);
  }

  @Get('errors')
  listErrors(
    @CurrentUser() user: AuthUser,
    @Query() query: Record<string, unknown>,
  ): Promise<KnowledgeErrorListResponse> {
    return this.knowledgeService.listErrors(user.userId, query);
  }
}

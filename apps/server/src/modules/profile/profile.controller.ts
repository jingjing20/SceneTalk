import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProfileResponse, ProfileService } from './profile.service';

@Controller('profile')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get()
  getProfile(@CurrentUser() user: AuthUser): Promise<ProfileResponse> {
    return this.profileService.getProfile(user.userId);
  }

  @Patch()
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<ProfileResponse> {
    return this.profileService.updateProfile(user.userId, body);
  }
}

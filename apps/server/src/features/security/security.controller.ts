import { Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';

import { AuthPendingGuard } from '../../infra/auth/auth-pending.guard';

import { UserSecurityService } from './user-security.service';

@Controller()
@UseGuards(AuthPendingGuard)
export class SecurityController {
  constructor(private readonly userSecurityService: UserSecurityService) {}

  @Get('users/:userId/security')
  async getUserSecurity(@Param('userId') userId: string) {
    return this.userSecurityService.getState(userId);
  }

  @Post('users/:userId/security/failed-login')
  async recordFailedLogin(@Param('userId') userId: string) {
    return this.userSecurityService.recordFailedLogin(userId);
  }

  @Delete('users/:userId/security')
  async resetUserSecurity(@Param('userId') userId: string) {
    await this.userSecurityService.reset(userId);
    return { ok: true };
  }
}

import { Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AuthPendingGuard } from '../../infra/auth/auth-pending.guard';

import { UserSecurityService } from './user-security.service';

@ApiTags('Security')
@ApiCookieAuth('session')
@Controller()
@UseGuards(AuthPendingGuard)
export class SecurityController {
  constructor(private readonly userSecurityService: UserSecurityService) {}

  @Get('users/:userId/security')
  @ApiOperation({ summary: '사용자 보안 상태 조회 (임시 차단)' })
  async getUserSecurity(@Param('userId') userId: string) {
    return this.userSecurityService.getState(userId);
  }

  @Post('users/:userId/security/failed-login')
  @ApiOperation({ summary: '로그인 실패 기록 (임시 차단)' })
  async recordFailedLogin(@Param('userId') userId: string) {
    return this.userSecurityService.recordFailedLogin(userId);
  }

  @Delete('users/:userId/security')
  @ApiOperation({ summary: '사용자 보안 상태 초기화 (임시 차단)' })
  async resetUserSecurity(@Param('userId') userId: string) {
    await this.userSecurityService.reset(userId);
    return { ok: true };
  }
}

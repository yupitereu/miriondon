import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AuthPendingGuard } from '../../infra/auth/auth-pending.guard';

import { UsersService } from './users.service';

@ApiTags('Users')
@ApiCookieAuth('session')
@Controller('users')
@UseGuards(AuthPendingGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: '사용자 목록 조회 (임시 차단)' })
  async findAll() {
    return this.usersService.findAll();
  }
}

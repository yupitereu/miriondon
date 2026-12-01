import { Controller, Get, UseGuards } from '@nestjs/common';

import { AuthPendingGuard } from '../../infra/auth/auth-pending.guard';

import { UsersService } from './users.service';

@Controller('users')
@UseGuards(AuthPendingGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async findAll() {
    return this.usersService.findAll();
  }
}

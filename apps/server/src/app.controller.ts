import { Controller, Get } from '@nestjs/common';

import { Public } from './features/auth/session.guard';

@Controller()
export class AppController {
  @Get()
  @Public()
  getHealth(): { status: 'ok' } {
    return { status: 'ok' };
  }
}

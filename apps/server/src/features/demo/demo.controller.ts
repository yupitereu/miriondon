import { Controller, Delete, ForbiddenException, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { AuthService } from '../auth/auth.service';
import { DEMO_SESSION_HEADER, Public, resolveClientIp } from '../auth/session.guard';

import { DemoOkResponseDto, DemoSessionResponseDto } from './demo.dto';
import { DemoService } from './demo.service';

@ApiTags('Demo')
@Controller('demo')
export class DemoController {
  constructor(
    private readonly demo: DemoService,
    private readonly auth: AuthService
  ) {}

  @Public()
  @Post('session')
  @ApiOperation({ operationId: 'createDemoSession', summary: '비로그인 체험용 일회성 샘플 가계부 세션 생성' })
  @ApiOkResponse({ type: DemoSessionResponseDto })
  createSession(@Req() req: Request) {
    if (req.headers.origin !== this.auth.origin()) throw new ForbiddenException('요청을 확인할 수 없습니다.');
    const previous = typeof req.headers[DEMO_SESSION_HEADER] === 'string' ? req.headers[DEMO_SESSION_HEADER].trim() : undefined;
    return this.demo.createSession(resolveClientIp(req), previous);
  }

  @Public()
  @Delete('session')
  @ApiOperation({ operationId: 'deleteDemoSession', summary: '현재 체험 세션 즉시 종료 및 DB 정리' })
  @ApiOkResponse({ type: DemoOkResponseDto })
  async deleteSession(@Req() req: Request) {
    if (req.headers.origin !== this.auth.origin()) throw new ForbiddenException('요청을 확인할 수 없습니다.');
    const token = typeof req.headers[DEMO_SESSION_HEADER] === 'string' ? req.headers[DEMO_SESSION_HEADER].trim() : undefined;
    await this.demo.cleanupDemoSession(token);
    return { ok: true };
  }
}

import { BadRequestException, Body, Controller, Get, HttpException, Post, Query, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';

import { AuthConsentRequestDto, AuthConsentResponseDto, AuthErrorResponseDto, AuthMeResponseDto } from './auth.dto';
import { AuthFinishError, AuthService, SESSION_IDLE_SECONDS } from './auth.service';
import { cookie, Public, resolveClientIp, resolveKeyCache, type AuthenticatedRequest } from './session.guard';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('kakao/start')
  @Public()
  @ApiOperation({ operationId: 'authKakaoStart', summary: '카카오 OAuth 로그인 시작 (302 리다이렉트)' })
  @ApiQuery({ name: 'prompt', required: false, enum: ['login'], description: '다른 계정으로 로그인할 때 카카오 재인증 요청' })
  @ApiResponse({ status: 302, description: 'oauth_state 쿠키 발급 후 카카오 인가 화면으로 이동' })
  @ApiServiceUnavailableResponse({ type: AuthErrorResponseDto, description: '로그인 시작 실패 (카카오 설정 누락 또는 상태 저장 실패)' })
  async start(@Req() req: Request, @Res() res: Response, @Query('prompt') prompt?: string) {
    try {
      const clientIp = resolveClientIp(req);
      const [rateLimitResult, startResult] = await Promise.allSettled([this.auth.enforceStartRateLimit(clientIp), this.auth.start(prompt === 'login')]);
      if (rateLimitResult.status === 'rejected') throw rateLimitResult.reason;
      if (startResult.status === 'rejected') throw startResult.reason;
      const result = startResult.value;
      res.setHeader('Cache-Control', 'no-store');
      res.cookie('oauth_state', result.state, this.auth.cookieOptions(300000));
      return res.redirect(302, result.url);
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 429) {
        return res.status(429).json({ message: error.message });
      }
      return res.status(503).json({ message: '로그인을 시작할 수 없습니다.' });
    }
  }

  @Get('kakao/callback')
  @Public()
  @ApiOperation({ operationId: 'authKakaoCallback', summary: '카카오 OAuth 콜백 (세션·키 쿠키 발급 후 프론트 이동)' })
  @ApiQuery({ name: 'state', required: true, type: String })
  @ApiQuery({ name: 'code', required: true, type: String })
  @ApiResponse({ status: 303, description: '로그인 성공 시 미사용 7일 session·브라우저 세션 key_cache 쿠키를 발급하고 월별 결산으로 이동. 실패 시 /auth로 이동' })
  @ApiServiceUnavailableResponse({ type: AuthErrorResponseDto, description: '클라이언트 오리진 확인 실패 등으로 콜백 처리 불가' })
  async callback(@Req() req: Request, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    let session: Awaited<ReturnType<AuthService['finish']>>;
    try {
      const { state, code } = req.query;
      session = await this.auth.finish(typeof state === 'string' ? state : undefined, cookie(req, 'oauth_state'), typeof code === 'string' ? code : undefined);
    } catch (error) {
      console.error('[auth] Kakao callback failed', {
        stage: error instanceof AuthFinishError ? error.stage : 'unknown',
        causeType: error instanceof AuthFinishError && error.cause instanceof Error ? error.cause.name : 'unknown'
      });
      try {
        res.clearCookie('oauth_state', this.auth.cookieOptions(0));
        return res.redirect(303, `${this.auth.origin()}/auth?login=failed`);
      } catch {
        return res.status(503).json({ message: '로그인을 완료할 수 없습니다.' });
      }
    }
    res.clearCookie('oauth_state', this.auth.cookieOptions(0));
    res.cookie('session', session.id, this.auth.cookieOptions(SESSION_IDLE_SECONDS * 1000));
    res.cookie('key_cache', session.keySecret, this.auth.cookieOptions());
    return res.redirect(303, `${this.auth.origin()}/settlement/monthly`);
  }

  @Get('me')
  @ApiCookieAuth('session')
  @ApiOperation({ operationId: 'authMe', summary: '현재 로그인 사용자 프로필 조회' })
  @ApiOkResponse({ type: AuthMeResponseDto, description: '현재 로그인 사용자 프로필, 갱신된 session 쿠키와 브라우저 세션 key_cache 쿠키' })
  @ApiUnauthorizedResponse({ type: AuthErrorResponseDto, description: '세션 또는 키 캐시 쿠키가 유효하지 않음' })
  @ApiServiceUnavailableResponse({ type: AuthErrorResponseDto, description: '세션/프로필 복호화 서버 오류' })
  async me(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const sessionId = req.authenticated.id;
      const existing = resolveKeyCache(req);
      const keySecretValid = Boolean(this.auth.keySecretDetails(sessionId, existing));
      const keySecret = keySecretValid ? existing : sessionId ? this.auth.newKeySecret(sessionId) : undefined;
      const profile = await this.auth.me(req.authenticated, keySecret);
      if (keySecret && !req.authenticated.isDemo) res.cookie('key_cache', keySecret, this.auth.cookieOptions());
      return res.json(profile);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      const status = error instanceof Error && error.name === 'UnauthorizedException' ? 401 : 503;
      if (status === 503) {
        const isDev = process.env.NODE_ENV !== 'production';
        const causeCode = error && typeof error === 'object' && 'code' in error ? (error as { code?: unknown }).code : undefined;
        console.error('[auth] Session profile load failed', {
          keyCacheCookiePresent: Boolean(cookie(req, 'key_cache')),
          causeType: error instanceof Error ? error.name : 'unknown',
          ...(causeCode !== undefined ? { causeCode } : {}),
          ...(isDev ? { causeMessage: error instanceof Error ? error.message : String(error) } : {})
        });
      }
      return res.status(status).json({ message: '로그인 정보를 확인할 수 없습니다.' });
    }
  }

  @Post('consent')
  @ApiCookieAuth('session')
  @ApiOperation({ operationId: 'authAcceptTerms', summary: '이용약관 및 개인정보처리방침 필수 동의 저장' })
  @ApiBody({ type: AuthConsentRequestDto })
  @ApiOkResponse({ type: AuthConsentResponseDto })
  @ApiBadRequestResponse({ type: AuthErrorResponseDto })
  @ApiUnauthorizedResponse({ type: AuthErrorResponseDto })
  async acceptTerms(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = z.object({ termsAgreed: z.literal(true), privacyAgreed: z.literal(true) }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException('이용약관과 개인정보처리방침에 모두 동의해 주세요.');
    return this.auth.acceptTerms(req.authenticated.user.id);
  }

  @Post('logout')
  @Public()
  @ApiOperation({ operationId: 'authLogout', summary: '로그아웃 (세션 삭제 및 쿠키 제거)' })
  @ApiNoContentResponse({ description: '로그아웃 완료' })
  @ApiForbiddenResponse({ type: AuthErrorResponseDto, description: '허용되지 않은 Origin 요청' })
  @ApiServiceUnavailableResponse({ type: AuthErrorResponseDto, description: '로그아웃 처리 실패' })
  async logout(@Req() req: Request, @Res() res: Response) {
    try {
      if (req.headers.origin !== this.auth.origin()) return res.status(403).json({ message: '요청을 확인할 수 없습니다.' });
      await this.auth.logout(cookie(req, 'session'));
      res.clearCookie('session', this.auth.cookieOptions(0));
      res.clearCookie('key_cache', this.auth.cookieOptions(0));
      return res.status(204).send();
    } catch {
      return res.status(503).json({ message: '로그아웃을 완료할 수 없습니다.' });
    }
  }

  @Post('clear-invalid-session')
  @Public()
  @ApiOperation({ operationId: 'authClearInvalidSession', summary: '만료·무효 세션 쿠키 정리' })
  @ApiNoContentResponse({ description: '무효 쿠키 정리 완료' })
  @ApiForbiddenResponse({ type: AuthErrorResponseDto, description: '허용되지 않은 Origin 요청' })
  @ApiConflictResponse({ type: AuthErrorResponseDto, description: '유효한 세션이 이미 존재함' })
  @ApiServiceUnavailableResponse({ type: AuthErrorResponseDto, description: '세션 정리 처리 실패' })
  async clearInvalidSession(@Req() req: Request, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.headers.origin !== this.auth.origin()) return res.status(403).json({ message: '요청을 확인할 수 없습니다.' });
      const sessionId = cookie(req, 'session');
      try {
        await this.auth.authenticate(sessionId);
        return res.status(409).json({ message: '유효한 로그인 상태가 있습니다.' });
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'UnauthorizedException') throw error;
      }
      await this.auth.logout(sessionId);
      res.clearCookie('session', this.auth.cookieOptions(0));
      res.clearCookie('key_cache', this.auth.cookieOptions(0));
      return res.status(204).send();
    } catch {
      return res.status(503).json({ message: '로그인 상태를 정리할 수 없습니다.' });
    }
  }
}

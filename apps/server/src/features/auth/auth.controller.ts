import { Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { AuthService } from './auth.service';
import { cookie, Public, type AuthenticatedRequest } from './session.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('kakao/start')
  @Public()
  async start(@Res() res: Response) {
    try {
      const result = await this.auth.start();
      res.setHeader('Cache-Control', 'no-store');
      res.cookie('oauth_state', result.state, this.auth.cookieOptions(300000));
      return res.redirect(302, result.url);
    } catch {
      return res.status(503).json({ message: '로그인을 시작할 수 없습니다.' });
    }
  }

  @Get('kakao/callback')
  @Public()
  async callback(@Req() req: Request, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const { state, code } = req.query;
      const session = await this.auth.finish(typeof state === 'string' ? state : undefined, cookie(req, 'oauth_state'), typeof code === 'string' ? code : undefined);
      res.clearCookie('oauth_state', this.auth.cookieOptions(0));
      res.cookie('session', session.id, this.auth.cookieOptions(30 * 86400000));
      res.cookie('key_cache', session.keySecret, this.auth.cookieOptions(8 * 3600000));
      return res.redirect(303, `${this.auth.origin()}/auth?login=success`);
    } catch {
      try {
        res.clearCookie('oauth_state', this.auth.cookieOptions(0));
        return res.redirect(303, `${this.auth.origin()}/auth?login=failed`);
      } catch {
        return res.status(503).json({ message: '로그인을 완료할 수 없습니다.' });
      }
    }
  }

  @Get('me')
  async me(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const sessionId = req.authenticated.id;
      const existing = cookie(req, 'key_cache');
      const keySecret = this.auth.keySecretDetails(sessionId, existing) ? existing : sessionId ? this.auth.newKeySecret(sessionId) : undefined;
      const profile = await this.auth.me(req.authenticated, keySecret);
      if (keySecret && keySecret !== existing) res.cookie('key_cache', keySecret, this.auth.cookieOptions(8 * 3600000));
      return res.json(profile);
    } catch (error) {
      return res.status(error instanceof Error && error.name === 'UnauthorizedException' ? 401 : 503).json({ message: '로그인 정보를 확인할 수 없습니다.' });
    }
  }

  @Post('logout')
  @Public()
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

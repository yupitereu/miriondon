import { CanActivate, ExecutionContext, ForbiddenException, Injectable, ServiceUnavailableException, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';

import { AuthService, SESSION_IDLE_SECONDS } from './auth.service';

const PUBLIC_ROUTE = 'public-route';
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);

export type AuthenticatedRequest = Request & { authenticated: Awaited<ReturnType<AuthService['authenticate']>> };

export const cookie = (req: Request, name: string) => {
  const pair = (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
};

/**
 * 스푸핑 가능한 x-forwarded-for 대신 Vercel 엣지 헤더 또는 직접 연결 IP를 추출합니다.
 */
export const resolveClientIp = (req: Request): string => {
  const vercelForwarded = req.headers['x-vercel-forwarded-for'];
  const edgeIp = typeof vercelForwarded === 'string' ? vercelForwarded.split(',')[0]?.trim() : undefined;
  return edgeIp || req.ip || 'unknown';
};

export const DEMO_SESSION_HEADER = 'x-demo-session';
export const DEMO_KEY_HEADER = 'x-demo-key';

const DEMO_BLOCKED_MESSAGE = '체험 모드에서는 이용할 수 없는 기능이에요. 무료로 가입해 이용해 보세요.';

const readHeader = (req: Request, name: string): string | undefined => {
  const value = req.headers[name];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
};

export const resolveKeyCache = (req: AuthenticatedRequest): string | undefined =>
  req.authenticated?.isDemo ? readHeader(req, DEMO_KEY_HEADER) : cookie(req, 'key_cache');

const assertDemoRouteAllowed = (req: Request) => {
  const path = (req.path || req.originalUrl || '').split('?')[0] ?? '';
  if (path.endsWith('/card-products/discover')) throw new ForbiddenException(DEMO_BLOCKED_MESSAGE);
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  if (path === '/demo/session') return;
  const blockedPatterns = [
    /^\/ledgers\/[^/]+\/plan(?:\/|$)/,
    /^\/ledgers\/[^/]+\/invitations(?:\/|$)/,
    /^\/ledgers\/[^/]+\/members(?:\/|$)/,
    /^\/ledgers\/[^/]+\/(?:delete|leave|transfer-owner|restore)(?:\/|$)/,
    /^\/invitations(?:\/|$)/,
    /^\/feedback(?:\/|$)/,
    /^\/onboarding(?:\/|$)/,
    /^\/profile(?:\/|$)/,
    /^\/auth\/(?:consent|logout)(?:\/|$)/
  ];
  if (blockedPatterns.some((pattern) => pattern.test(path))) throw new ForbiddenException(DEMO_BLOCKED_MESSAGE);
};

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    try {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== this.auth.origin()) throw new ForbiddenException('요청을 확인할 수 없습니다.');
      const demoHeader = readHeader(request, DEMO_SESSION_HEADER);
      const token = demoHeader ?? cookie(request, 'session');
      request.authenticated = await this.auth.authenticate(token);
      if (demoHeader && !request.authenticated.isDemo) throw new UnauthorizedException();
      if (request.authenticated.isDemo) {
        assertDemoRouteAllowed(request);
      } else {
        response.cookie('session', request.authenticated.id, this.auth.cookieOptions(SESSION_IDLE_SECONDS * 1000));
      }
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException('로그인 정보를 확인할 수 없습니다.');
    }
  }
}

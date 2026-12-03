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
      request.authenticated = await this.auth.authenticate(cookie(request, 'session'));
      response.cookie('session', request.authenticated.id, this.auth.cookieOptions(SESSION_IDLE_SECONDS * 1000));
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException('로그인 정보를 확인할 수 없습니다.');
    }
  }
}

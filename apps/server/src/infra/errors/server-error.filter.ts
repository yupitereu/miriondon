import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

import type { AuthenticatedRequest } from '../../features/auth/session.guard';
import { DatabaseService } from '../database/database.service';
import { serverErrors } from '../database/schema';
import { MailService } from '../mail/mail.service';

const ALERT_COOLDOWN_MS = 10 * 60 * 1000;
const MAX_COOLDOWN_KEYS = 200;
const MAX_PATH_LENGTH = 200;
const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_LENGTH = 4000;
const MAX_UA_LENGTH = 300;

const extractErrorCode = (exception: unknown): string | null => {
  if (!exception || typeof exception !== 'object') return null;
  const direct = (exception as { code?: unknown }).code;
  if (typeof direct === 'string' && direct.trim()) return direct.trim().slice(0, 60);
  const cause = (exception as { cause?: unknown }).cause;
  if (cause && typeof cause === 'object') {
    const nested = (cause as { code?: unknown }).code;
    if (typeof nested === 'string' && nested.trim()) return nested.trim().slice(0, 60);
  }
  return null;
};

const sanitizePath = (rawUrl?: string): string => {
  if (!rawUrl) return '/';
  const withoutQuery = rawUrl.split('?')[0] ?? '/';
  return withoutQuery.slice(0, MAX_PATH_LENGTH) || '/';
};

@Catch()
@Injectable()
export class ServerErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ServerErrorFilter.name);
  private readonly alertCooldowns = new Map<string, number>();

  constructor(
    private readonly db: DatabaseService,
    private readonly mail: MailService
  ) {}

  async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & Partial<AuthenticatedRequest>>();
    const res = http.getResponse<Response>();

    const isHttp = exception instanceof HttpException;
    const statusCode = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      await this.recordServerError(exception, req, statusCode);
    }

    if (res.headersSent) return;

    if (isHttp) {
      const body = exception.getResponse();
      if (typeof body === 'string') {
        res.status(statusCode).json({ statusCode, message: body });
      } else {
        res.status(statusCode).json(body);
      }
      return;
    }

    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error'
    });
  }

  private shouldSendAlert(fingerprint: string, nowMs: number): boolean {
    const lastSent = this.alertCooldowns.get(fingerprint);
    if (lastSent !== undefined && nowMs - lastSent < ALERT_COOLDOWN_MS) return false;
    if (this.alertCooldowns.size >= MAX_COOLDOWN_KEYS) {
      const oldestKey = this.alertCooldowns.keys().next().value;
      if (oldestKey !== undefined) this.alertCooldowns.delete(oldestKey);
    }
    this.alertCooldowns.set(fingerprint, nowMs);
    return true;
  }

  private async recordServerError(exception: unknown, req: Request & Partial<AuthenticatedRequest>, statusCode: number): Promise<void> {
    const method = (req?.method ?? 'UNKNOWN').slice(0, 16);
    const path = sanitizePath(req?.originalUrl ?? req?.url);
    const errorName = (exception instanceof Error ? exception.name : 'UnknownError').slice(0, 100);
    const errorMessage = (exception instanceof Error ? exception.message : String(exception)).slice(0, MAX_MESSAGE_LENGTH) || 'Unknown error';
    const errorCode = extractErrorCode(exception);
    const stack = exception instanceof Error && exception.stack ? exception.stack.slice(0, MAX_STACK_LENGTH) : null;
    const rawUa = req?.headers?.['user-agent'];
    const userAgent = (Array.isArray(rawUa) ? rawUa[0] : rawUa)?.trim().slice(0, MAX_UA_LENGTH) || null;
    const userId = req?.authenticated?.user?.id ?? null;
    const occurredAt = new Date();

    this.logger.error(`${statusCode} ${method} ${path} — ${errorName}: ${errorMessage}`, stack ?? undefined);

    let errorId: string | null = null;
    try {
      const [inserted] = await this.db.orm
        .insert(serverErrors)
        .values({
          userId,
          method,
          path,
          statusCode,
          errorName,
          errorMessage,
          errorCode,
          stack,
          userAgent
        })
        .returning({ id: serverErrors.id });
      errorId = inserted?.id ?? null;
    } catch (dbError) {
      this.logger.warn(`Failed to persist server error record: ${dbError instanceof Error ? dbError.message : String(dbError)}`);
    }

    const fingerprint = `${method}:${path}:${errorName}:${errorMessage.slice(0, 120)}`;
    if (this.shouldSendAlert(fingerprint, occurredAt.getTime())) {
      await this.mail.sendServerErrorAlert({
        errorId,
        method,
        path,
        statusCode,
        errorName,
        errorMessage,
        errorCode,
        stack,
        occurredAt
      });
    }
  }
}

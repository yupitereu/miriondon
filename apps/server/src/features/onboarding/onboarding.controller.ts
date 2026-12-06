import { BadRequestException, Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiExtraModels, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import { cookie, type AuthenticatedRequest } from '../auth/session.guard';

import { BusinessDto, onboardingSchema, OnboardingResponseDto, OnboardingTaxProfileResponseDto, TaxProfileDto } from './onboarding.dto';
import { OnboardingService } from './onboarding.service';

@ApiTags('Onboarding')
@ApiExtraModels(TaxProfileDto, BusinessDto)
@ApiCookieAuth('session')
@Controller('onboarding')
export class OnboardingController {
  constructor(
    private readonly onboarding: OnboardingService,
    private readonly auth: AuthService
  ) {}

  @Get('tax-profile')
  @ApiOperation({ operationId: 'getOnboardingTaxProfile', summary: '내 세무 설정 조회' })
  @ApiOkResponse({ type: OnboardingTaxProfileResponseDto })
  getTaxProfile(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    const secret = this.auth.ensureKeySecret(req.authenticated.id, cookie(req, 'key_cache'));
    if (secret.issued) res.cookie('key_cache', secret.token, this.auth.cookieOptions());
    return this.onboarding.getTaxProfile(req.authenticated, secret.raw);
  }

  @Post()
  @ApiOperation({ operationId: 'createOnboarding', summary: '가계부 및 초기 구성원·생활비 자산 생성' })
  @ApiCreatedResponse({ type: OnboardingResponseDto })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['ledgerId', 'name', 'icon', 'taxEnabled', 'outsiders', 'assets'],
      properties: {
        ledgerId: { type: 'string', format: 'uuid' },
        name: { type: 'string' },
        icon: { type: 'string', enum: ['home', 'book', 'user', 'users', 'heart', 'baby', 'wallet', 'piggy-bank', 'briefcase', 'plane', 'graduation', 'sparkles'] },
        taxEnabled: { type: 'boolean' },
        ownerTaxProfile: { $ref: '#/components/schemas/TaxProfileDto' },
        invitees: {
          type: 'array',
          maxItems: 0,
          items: {
            type: 'object',
            required: ['id', 'name', 'email', 'role'],
            properties: {
              id: { type: 'string', format: 'uuid' },
              name: { type: 'string' },
              email: { type: 'string' },
              role: { type: 'string', enum: ['admin', 'member'] },
              taxProfile: { $ref: '#/components/schemas/TaxProfileDto' }
            }
          }
        },
        outsiders: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'name'],
            properties: { id: { type: 'string', format: 'uuid' }, name: { type: 'string' }, taxProfile: { $ref: '#/components/schemas/TaxProfileDto' } }
          }
        },
        assets: {
          type: 'array',
          items: {
            type: 'object',
            required: ['kind', 'name', 'balance'],
            properties: {
              kind: { type: 'string', enum: ['bank_account', 'cash'] },
              ownerId: { type: 'string' },
              name: { type: 'string' },
              institution: { type: 'string' },
              memo: { type: 'string' },
              balance: { type: 'integer', minimum: 0 }
            }
          }
        }
      }
    }
  })
  async create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return this.onboarding.create(req.authenticated, parsed.data);
  }
}

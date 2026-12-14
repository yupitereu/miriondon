import { BadRequestException, Body, Controller, Post, Req } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiExtraModels, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { AuthenticatedRequest } from '../auth/session.guard';

import { BusinessDto, onboardingSchema, OnboardingResponseDto, TaxProfileDto } from './onboarding.dto';
import { OnboardingService } from './onboarding.service';

@ApiTags('Onboarding')
@ApiExtraModels(TaxProfileDto, BusinessDto)
@ApiCookieAuth('session')
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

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

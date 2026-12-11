import { BadRequestException, Body, Controller, Get, Patch, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import { cookie, type AuthenticatedRequest } from '../auth/session.guard';

import { profileInput, profileTaxInput, ProfileService, settingsInput } from './profile.service';

class ProfileLedgerDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() icon!: string;
}
class ProfileSettingsDto {
  @ApiProperty() avatarColor!: string;
  @ApiProperty({ type: String, nullable: true }) avatarSrc!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) defaultLedgerId!: string | null;
  @ApiProperty() canCreateLedger!: boolean;
  @ApiProperty({ type: [ProfileLedgerDto] }) ledgers!: ProfileLedgerDto[];
}
class ProfileUpdateDto {
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty() avatarColor!: string;
  @ApiProperty({ type: String, nullable: true }) avatarSrc!: string | null;
}
class DefaultLedgerDto {
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) defaultLedgerId!: string | null;
}
class SavedDto {
  @ApiProperty() ok!: boolean;
}

@ApiTags('Users')
@ApiCookieAuth('session')
@Controller('profile')
export class ProfileController {
  constructor(
    private readonly profile: ProfileService,
    private readonly auth: AuthService
  ) {}

  private secret(req: AuthenticatedRequest, res: Response) {
    const secret = this.auth.ensureKeySecret(req.authenticated.id, cookie(req, 'key_cache'));
    if (secret.issued) res.cookie('key_cache', secret.token, this.auth.cookieOptions());
    return secret.raw;
  }

  @Get()
  @ApiOperation({ operationId: 'getProfileSettings', summary: '내 프로필과 가계부 설정 조회' })
  @ApiOkResponse({ type: ProfileSettingsDto })
  get(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    return this.profile.get(req.authenticated, this.secret(req, res));
  }

  @Patch()
  @ApiOperation({ operationId: 'updateProfile', summary: '내 프로필 수정' })
  @ApiBody({ type: ProfileUpdateDto })
  @ApiOkResponse({ type: SavedDto })
  update(@Req() req: AuthenticatedRequest, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.profile.saveProfile(req.authenticated, this.parse(profileInput, body), this.secret(req, res));
  }

  @Patch('default-ledger')
  @ApiOperation({ operationId: 'updateDefaultLedger', summary: '기본 진입 가계부 설정' })
  @ApiBody({ type: DefaultLedgerDto })
  @ApiOkResponse({ type: SavedDto })
  defaultLedger(@Req() req: AuthenticatedRequest, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.profile.saveDefault(req.authenticated, this.parse(settingsInput, body), this.secret(req, res));
  }

  @Patch('tax')
  @ApiOperation({ operationId: 'updateProfileTax', summary: '내 세무 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['businesses'],
      properties: {
        taxStatus: { type: 'string', enum: ['해당 없음', '근로자', '근로자의 부양가족'] },
        businesses: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'name', 'active'],
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              businessNumber: { type: 'string' },
              vatType: { type: 'string', enum: ['간이과세자', '일반과세자', '면세사업자'] },
              active: { type: 'boolean' }
            }
          }
        }
      }
    }
  })
  @ApiOkResponse({ type: SavedDto })
  tax(@Req() req: AuthenticatedRequest, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.profile.saveTax(req.authenticated, this.parse(profileTaxInput, body), this.secret(req, res));
  }

  private parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const result = schema.safeParse(body);
    if (!result.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return result.data;
  }
}

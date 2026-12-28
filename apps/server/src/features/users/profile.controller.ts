import { BadRequestException, Body, Controller, Delete, Get, Patch, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import 'multer';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import { cookie, resolveKeyCache, type AuthenticatedRequest } from '../auth/session.guard';
import { OnboardingTaxProfileResponseDto } from '../onboarding/onboarding.dto';

import { profileInput, profileTaxInput, ProfileService, settingsInput } from './profile.service';

class ProfileLedgerDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() icon!: string;
  @ApiProperty({ enum: ['owner', 'admin', 'member'] }) role!: 'owner' | 'admin' | 'member';
}
class ProfilePassDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['signup_trial', 'percent_discount', 'fixed_discount'] }) benefitKind!: string;
  @ApiProperty({ enum: ['basic', 'plus', 'family'] }) targetPlan!: string;
  @ApiProperty() durationMonths!: number;
  @ApiProperty({ enum: ['available', 'used', 'expired'] }) status!: 'available' | 'used' | 'expired';
  @ApiProperty({ type: String, nullable: true }) expiresAt!: string | null;
}
class ProfileSettingsDto {
  @ApiProperty() avatarColor!: string;
  @ApiProperty({ type: String, nullable: true }) avatarSrc!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) defaultLedgerId!: string | null;
  @ApiProperty() canCreateLedger!: boolean;
  @ApiProperty({ type: [ProfileLedgerDto] }) ledgers!: ProfileLedgerDto[];
  @ApiProperty({ type: [ProfilePassDto] }) passes!: ProfilePassDto[];
}
class ProfileUpdateDto {
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty() avatarColor!: string;
  @ApiProperty({ enum: ['color', 'image'] }) avatarMode!: 'color' | 'image';
  @ApiProperty({ type: 'string', format: 'binary', required: false }) avatar?: string;
}
class ProfileUpdatedDto {
  @ApiProperty() ok!: boolean;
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
    const secret = this.auth.ensureKeySecret(req.authenticated.id, resolveKeyCache(req));
    if (secret.issued && !req.authenticated.isDemo) res.cookie('key_cache', secret.token, this.auth.cookieOptions());
    return secret.raw;
  }

  private cachedAvatarUrl(req: AuthenticatedRequest) {
    if (req.authenticated.isDemo) return undefined;
    const value = cookie(req, 'profile_hint');
    if (!value) return undefined;
    try {
      const hint: unknown = JSON.parse(decodeURIComponent(value));
      return typeof hint === 'object' && hint !== null && 'avatarSrc' in hint && typeof hint.avatarSrc === 'string' ? hint.avatarSrc : undefined;
    } catch {
      return undefined;
    }
  }

  @Get()
  @ApiOperation({ operationId: 'getProfileSettings', summary: '내 프로필과 가계부 설정 조회' })
  @ApiOkResponse({ type: ProfileSettingsDto })
  get(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    return this.profile.get(req.authenticated, this.secret(req, res), this.cachedAvatarUrl(req));
  }

  @Patch()
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: { fileSize: 4 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) callback(null, true);
        else callback(new BadRequestException('PNG, JPG 또는 WebP 이미지를 선택해 주세요.'), false);
      }
    })
  )
  @ApiOperation({ operationId: 'updateProfile', summary: '내 프로필 수정' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ProfileUpdateDto })
  @ApiOkResponse({ type: ProfileUpdatedDto })
  /** 프로필 정보와 선택한 이미지 파일을 함께 저장한다. */
  update(@Req() req: AuthenticatedRequest, @Body() body: unknown, @UploadedFile() avatar: Express.Multer.File | undefined, @Res({ passthrough: true }) res: Response) {
    return this.profile.saveProfile(req.authenticated, this.parse(profileInput, body), this.secret(req, res), avatar, this.cachedAvatarUrl(req));
  }

  @Patch('default-ledger')
  @ApiOperation({ operationId: 'updateDefaultLedger', summary: '기본 진입 가계부 설정' })
  @ApiBody({ type: DefaultLedgerDto })
  @ApiOkResponse({ type: SavedDto })
  defaultLedger(@Req() req: AuthenticatedRequest, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.profile.saveDefault(req.authenticated, this.parse(settingsInput, body), this.secret(req, res));
  }

  @Get('tax')
  @ApiOperation({ operationId: 'getProfileTax', summary: '내 세무 설정 조회' })
  @ApiOkResponse({ type: OnboardingTaxProfileResponseDto })
  taxProfile(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    return this.profile.getTax(req.authenticated, this.secret(req, res));
  }

  @Patch('tax')
  @ApiOperation({ operationId: 'updateProfileTax', summary: '내 세무 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['businesses'],
      properties: {
        taxStatus: { type: 'string', enum: ['해당 없음', '근로자', '근로자의 부양가족'] },
        isFreelancer: { type: 'boolean' },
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

  /** 회원 탈퇴를 처리하고 해당 계정의 모든 Redis 세션 및 쿠키를 정리한다. */
  @Delete()
  @ApiOperation({ operationId: 'withdrawAccount', summary: '회원 탈퇴' })
  @ApiOkResponse({ type: SavedDto })
  async withdraw(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    await this.profile.withdraw(req.authenticated, this.secret(req, res));
    await this.auth.revokeAllSessions(req.authenticated.userRef, req.authenticated.id).catch(() => undefined);
    res.clearCookie('session', this.auth.cookieOptions(0));
    res.clearCookie('key_cache', this.auth.cookieOptions(0));
    return { ok: true };
  }

  private parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const result = schema.safeParse(body);
    if (!result.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return result.data;
  }
}

import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import { cookie, type AuthenticatedRequest } from '../auth/session.guard';
import { taxProfile } from '../onboarding/onboarding.dto';

import { LedgerSettingsService } from './ledger-settings.service';

const ledgerIdSchema = z.uuid();
const basicSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(30),
    icon: z.enum(['home', 'book', 'user', 'users', 'heart', 'baby', 'wallet', 'piggy-bank', 'briefcase', 'plane', 'graduation', 'sparkles']),
    taxEnabled: z.boolean()
  })
  .strict();
const assetSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    institution: z.string().trim().max(80),
    ownerMemberId: z.uuid(),
    kind: z.enum(['cash_account', 'savings_investment', 'receivable_deposit', 'liability']),
    subtype: z.string(),
    inactive: z.boolean(),
    memo: z.string().trim().max(300),
    version: z.string().regex(/^\d+$/)
  })
  .strict();
const createAssetSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    institution: z.string().trim().max(80),
    ownerMemberId: z.uuid(),
    kind: z.enum(['cash_account', 'savings_investment', 'receivable_deposit', 'liability']),
    subtype: z.enum([
      'cash',
      'bank_account',
      'savings',
      'investment',
      'pension',
      'foreign_currency_account',
      'gold_account',
      'physical_gold',
      'real_estate',
      'loan_receivable',
      'rental_deposit_asset',
      'loan_payable',
      'borrowed_money',
      'rental_deposit_liability',
      'other_liability'
    ]),
    balance: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .default('0')
      .transform((value) => value ?? '0'),
    memo: z.string().trim().max(300),
    currency: z.string().regex(/^[A-Z]{3}$/)
  })
  .strict()
  .refine((value) => {
    const compatible: Record<string, readonly string[]> = {
      cash_account: ['cash', 'bank_account'],
      savings_investment: ['bank_account', 'savings', 'investment', 'pension', 'foreign_currency_account', 'gold_account', 'physical_gold', 'real_estate'],
      receivable_deposit: ['loan_receivable', 'rental_deposit_asset'],
      liability: ['loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability']
    };
    return (compatible[value.kind] ?? []).includes(value.subtype);
  });
const cardSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    issuer: z.string().trim().min(1).max(80),
    lastFour: z.string().regex(/^\d{4}$/),
    ownerMemberId: z.uuid(),
    paymentAssetId: z.uuid(),
    fundingAssetId: z.uuid(),
    paymentDay: z.number().int().min(1).max(31).nullable(),
    status: z.enum(['active', 'inactive']),
    version: z.string().regex(/^\d+$/)
  })
  .strict();
const categorySettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    type: z.enum(['consumption', 'saving_investment']),
    order: z.number().int().min(0),
    status: z.enum(['active', 'inactive']),
    defaultBudget: z.string().regex(/^\d{1,15}$/)
  })
  .strict();
const createCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    type: z.enum(['consumption', 'saving_investment']),
    defaultBudget: z
      .string()
      .regex(/^\d{1,15}$/)
      .default('0')
  })
  .strict();
const recurringRuleSettingsSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    payer: z.string().trim().max(120).nullable(),
    amount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable(),
    ownerMemberId: z.uuid(),
    personId: z.uuid().nullable(),
    cardId: z.uuid().nullable(),
    assetId: z.uuid().nullable(),
    categoryId: z.uuid().nullable(),
    startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    day: z.number().int().min(1).max(31),
    monthOffset: z.number().int().min(-12).max(12),
    status: z.enum(['active', 'paused']),
    version: z.string().regex(/^\d+$/)
  })
  .strict();
const createRecurringRuleSchema = z
  .object({
    kind: z.enum(['income', 'expense']),
    title: z.string().trim().min(1).max(120),
    payer: z.string().trim().max(120).nullable(),
    amount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable(),
    ownerMemberId: z.uuid(),
    personId: z.uuid().nullable(),
    cardId: z.uuid().nullable(),
    assetId: z.uuid().nullable(),
    categoryId: z.uuid().nullable(),
    startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    day: z.number().int().min(1).max(31),
    monthOffset: z.number().int().min(-12).max(12),
    incomeType: z.string().trim().max(50).nullable()
  })
  .strict()
  .refine((value) => (value.kind === 'income' ? Boolean(value.incomeType) : value.incomeType === null));
const memberInviteSchema = z.object({ name: z.string().trim().min(1).max(30), email: z.email().max(254), role: z.enum(['admin', 'member']), personId: z.uuid().optional() }).strict();
const outsiderSchema = z.object({ name: z.string().trim().min(1).max(30) }).strict();
const memberTaxProfileSchema = taxProfile.refine((profile) => profile.businesses.every((business) => business.vatType), { message: '사업자별 부가가치세 유형을 선택해 주세요.' });
const memberRoleSchema = z.object({ role: z.enum(['owner', 'admin', 'member']) }).strict();

class LedgerSettingsLedgerDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) memberId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() icon!: string;
  @ApiProperty() taxEnabled!: boolean;
  @ApiProperty({ enum: ['owner', 'admin', 'member'] }) role!: string;
  @ApiProperty() version!: string;
}
class LedgerSettingsMemberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: ['소유자', '관리자', '구성원'] }) role!: string;
  @ApiProperty() pending!: boolean;
  @ApiPropertyOptional() invitationExpired?: boolean;
  @ApiPropertyOptional({ format: 'uuid' }) linkedPersonId?: string;
  @ApiPropertyOptional() linkedPersonName?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true }) taxProfile?: Record<string, unknown>;
}
class LedgerSettingsOutsiderDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true }) taxProfile?: Record<string, unknown>;
}
class LedgerSettingsAssetDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() institution!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() subtype!: string;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty() inactive!: boolean;
  @ApiProperty({ type: String, nullable: true }) balance!: string | null;
  @ApiProperty() memo!: string;
  @ApiProperty() version!: string;
  @ApiProperty() updatedAt!: string;
}
class LedgerSettingsCardDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() issuer!: string;
  @ApiProperty() lastFour!: string;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty({ format: 'uuid' }) paymentAssetId!: string;
  @ApiProperty({ format: 'uuid' }) fundingAssetId!: string;
  @ApiProperty({ type: Number, nullable: true }) paymentDay!: number | null;
  @ApiProperty() cardType!: string;
  @ApiProperty({ format: 'uuid' }) conditionId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() version!: string;
}
class LedgerSettingsCategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty() order!: number;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true }) defaultBudget!: string | null;
}
class LedgerSettingsRecurringRuleDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) payer!: string | null;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) personId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) cardId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) assetId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) categoryId!: string | null;
  @ApiProperty() startMonth!: string;
  @ApiProperty() day!: number;
  @ApiProperty() monthOffset!: number;
  @ApiProperty({ type: String, nullable: true }) incomeType!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty() version!: string;
}
class LedgerSettingsResponseDto {
  @ApiProperty({ type: LedgerSettingsLedgerDto }) ledger!: LedgerSettingsLedgerDto;
  @ApiProperty({ type: [LedgerSettingsMemberDto] }) members!: LedgerSettingsMemberDto[];
  @ApiProperty({ type: [LedgerSettingsOutsiderDto] }) outsiders!: LedgerSettingsOutsiderDto[];
  @ApiProperty({ type: [LedgerSettingsAssetDto] }) assets!: LedgerSettingsAssetDto[];
  @ApiProperty({ type: [LedgerSettingsCardDto] }) cards!: LedgerSettingsCardDto[];
  @ApiProperty({ type: [LedgerSettingsCategoryDto] }) categories!: LedgerSettingsCategoryDto[];
  @ApiProperty({ type: [LedgerSettingsRecurringRuleDto] }) recurringRules!: LedgerSettingsRecurringRuleDto[];
}
class LedgerSettingsSavedDto {
  @ApiProperty() ok!: boolean;
}

@ApiTags('Ledger settings')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/settings')
export class LedgerSettingsController {
  constructor(
    private readonly settings: LedgerSettingsService,
    private readonly auth: AuthService
  ) {}

  private secret(req: AuthenticatedRequest, res: Response) {
    const secret = this.auth.ensureKeySecret(req.authenticated.id, cookie(req, 'key_cache'));
    if (secret.issued) res.cookie('key_cache', secret.token, this.auth.cookieOptions());
    return secret.raw;
  }

  @Get()
  @ApiOperation({ operationId: 'getLedgerSettings', summary: '가계부 설정 조회' })
  @ApiOkResponse({ type: LedgerSettingsResponseDto })
  get(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');
    return this.settings.get(req.authenticated, parsedId.data, this.secret(req, res));
  }

  @Patch('basic')
  @ApiOperation({ operationId: 'updateLedgerBasicSettings', summary: '가계부 기본 정보 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'icon', 'taxEnabled'],
      properties: {
        name: { type: 'string', maxLength: 30 },
        icon: { type: 'string', enum: ['home', 'book', 'user', 'users', 'heart', 'baby', 'wallet', 'piggy-bank', 'briefcase', 'plane', 'graduation', 'sparkles'] },
        taxEnabled: { type: 'boolean' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateBasic(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = basicSettingsSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return this.settings.updateBasic(req.authenticated, parsedId.data, parsedBody.data, this.secret(req, res));
  }

  @Patch('assets/:assetId')
  @ApiOperation({ operationId: 'updateLedgerSettingsAsset', summary: '가계부 자산 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'institution', 'ownerMemberId', 'kind', 'subtype', 'inactive', 'memo', 'version'],
      properties: {
        name: { type: 'string' },
        institution: { type: 'string' },
        ownerMemberId: { type: 'string', format: 'uuid' },
        kind: { type: 'string', enum: ['cash_account', 'savings_investment', 'receivable_deposit', 'liability'] },
        subtype: { type: 'string' },
        inactive: { type: 'boolean' },
        memo: { type: 'string' },
        version: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateAsset(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('assetId') assetId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), assetSettingsSchema]).safeParse([ledgerId, assetId, body]);
    if (!parsed.success) throw new BadRequestException('자산 정보를 확인해 주세요.');
    return this.settings.updateAsset(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], this.secret(req, res));
  }

  @Post('assets')
  @ApiOperation({ operationId: 'createLedgerSettingsAsset', summary: '가계부 자산 추가' })
  @ApiBody({ schema: { type: 'object', additionalProperties: true } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  createAsset(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createAssetSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('자산 정보를 확인해 주세요.');
    return this.settings.createAsset(req.authenticated, parsed.data[0], parsed.data[1], this.secret(req, res));
  }

  @Patch('cards/:cardId')
  @ApiOperation({ operationId: 'updateLedgerSettingsCard', summary: '가계부 카드 설정 수정' })
  @ApiBody({ schema: { type: 'object', additionalProperties: true } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateCard(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('cardId') cardId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), cardSettingsSchema]).safeParse([ledgerId, cardId, body]);
    if (!parsed.success) throw new BadRequestException('카드 정보를 확인해 주세요.');
    return this.settings.updateCard(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], this.secret(req, res));
  }

  @Patch('categories/:categoryId')
  @ApiOperation({ operationId: 'updateLedgerSettingsCategory', summary: '가계부 분류·예산 설정 수정' })
  @ApiBody({ schema: { type: 'object', additionalProperties: true } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateCategory(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('categoryId') categoryId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), categorySettingsSchema]).safeParse([ledgerId, categoryId, body]);
    if (!parsed.success) throw new BadRequestException('분류와 예산 정보를 확인해 주세요.');
    return this.settings.updateCategory(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], this.secret(req, res));
  }

  @Post('categories')
  @ApiOperation({ operationId: 'createLedgerSettingsCategory', summary: '가계부 분류 추가' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'type'],
      properties: { name: { type: 'string', maxLength: 60 }, type: { type: 'string', enum: ['consumption', 'saving_investment'] }, defaultBudget: { type: 'string', default: '0' } }
    }
  })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  createCategory(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createCategorySchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('분류 정보를 확인해 주세요.');
    return this.settings.createCategory(req.authenticated, parsed.data[0], parsed.data[1], this.secret(req, res));
  }

  @Patch('recurring-rules/:ruleId')
  @ApiOperation({ operationId: 'updateLedgerSettingsRecurringRule', summary: '고정 수입·지출 설정 수정' })
  @ApiBody({ schema: { type: 'object', additionalProperties: true } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateRecurringRule(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('ruleId') ruleId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), recurringRuleSettingsSchema]).safeParse([ledgerId, ruleId, body]);
    if (!parsed.success) throw new BadRequestException('고정 거래 정보를 확인해 주세요.');
    return this.settings.updateRecurringRule(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], this.secret(req, res));
  }

  @Post('recurring-rules')
  @ApiOperation({ operationId: 'createLedgerSettingsRecurringRule', summary: '고정 수입·지출 추가' })
  @ApiBody({ schema: { type: 'object', additionalProperties: true } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  createRecurringRule(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createRecurringRuleSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('고정 거래 정보를 확인해 주세요.');
    return this.settings.createRecurringRule(req.authenticated, parsed.data[0], parsed.data[1], this.secret(req, res));
  }

  @Post('members')
  @ApiOperation({ operationId: 'inviteLedgerSettingsMember', summary: '가계부 구성원 초대 추가' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'email', 'role'],
      properties: {
        name: { type: 'string', maxLength: 30 },
        email: { type: 'string', format: 'email' },
        role: { type: 'string', enum: ['admin', 'member'] },
        personId: { type: 'string', format: 'uuid' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  inviteMember(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, memberInviteSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('초대 정보를 확인해 주세요.');
    return this.settings.inviteMember(req.authenticated, parsed.data[0], parsed.data[1], this.secret(req, res));
  }

  @Post('outsiders')
  @ApiOperation({ operationId: 'addLedgerSettingsOutsider', summary: '미참여 인물 추가' })
  @ApiBody({ schema: { type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 30 } } } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  addOutsider(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, outsiderSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('이름을 확인해 주세요.');
    return this.settings.addOutsider(req.authenticated, parsed.data[0], parsed.data[1].name, this.secret(req, res));
  }

  @Patch('outsiders/:personId')
  @ApiOperation({ operationId: 'updateLedgerSettingsOutsider', summary: '미참여 인물 이름 수정' })
  @ApiBody({ schema: { type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 30 } } } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateOutsider(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('personId') personId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), outsiderSchema]).safeParse([ledgerId, personId, body]);
    if (!parsed.success) throw new BadRequestException('미참여 인물 정보를 확인해 주세요.');
    return this.settings.updateOutsider(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2].name, this.secret(req, res));
  }

  @Patch('outsiders/:personId/tax-profile')
  @ApiOperation({ operationId: 'updateLedgerSettingsOutsiderTaxProfile', summary: '미참여 구성원 세무 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['businesses'],
      properties: { taxStatus: { type: 'string', enum: ['해당 없음', '근로자', '근로자의 부양가족'] }, businesses: { type: 'array', items: { type: 'object', additionalProperties: true } } }
    }
  })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateOutsiderTaxProfile(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @Param('personId') personId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response
  ) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), memberTaxProfileSchema]).safeParse([ledgerId, personId, body]);
    if (!parsed.success) throw new BadRequestException('세무 정보를 확인해 주세요.');
    return this.settings.updateOutsiderTaxProfile(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], this.secret(req, res));
  }

  @Delete('outsiders/:personId')
  @ApiOperation({ operationId: 'removeLedgerSettingsOutsider', summary: '미참여 인물 비활성화' })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  removeOutsider(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('personId') personId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid()]).safeParse([ledgerId, personId]);
    if (!parsed.success) throw new BadRequestException('미참여 인물 정보를 확인해 주세요.');
    return this.settings.removeOutsider(req.authenticated, parsed.data[0], parsed.data[1], this.secret(req, res));
  }

  @Patch('members/:memberId')
  @ApiOperation({ operationId: 'updateLedgerSettingsMemberRole', summary: '가계부 구성원 역할 변경' })
  @ApiBody({ schema: { type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['owner', 'admin', 'member'] } } } })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateMemberRole(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('memberId') memberId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), memberRoleSchema]).safeParse([ledgerId, memberId, body]);
    if (!parsed.success) throw new BadRequestException('구성원 역할을 확인해 주세요.');
    return this.settings.updateMemberRole(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2].role, this.secret(req, res));
  }

  @Patch('members/:memberId/tax-profile')
  @ApiOperation({ operationId: 'updateLedgerSettingsMemberTaxProfile', summary: '초대 구성원 세무 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['businesses'],
      properties: { taxStatus: { type: 'string', enum: ['해당 없음', '근로자', '근로자의 부양가족'] }, businesses: { type: 'array', items: { type: 'object', additionalProperties: true } } }
    }
  })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  updateMemberTaxProfile(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('memberId') memberId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), memberTaxProfileSchema]).safeParse([ledgerId, memberId, body]);
    if (!parsed.success) throw new BadRequestException('세무 정보를 확인해 주세요.');
    return this.settings.updateMemberTaxProfile(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], this.secret(req, res));
  }

  @Delete('members/:memberId')
  @ApiOperation({ operationId: 'removeLedgerSettingsMember', summary: '가계부 구성원 내보내기 또는 초대 취소' })
  @ApiOkResponse({ type: LedgerSettingsSavedDto })
  removeMember(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('memberId') memberId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid()]).safeParse([ledgerId, memberId]);
    if (!parsed.success) throw new BadRequestException('구성원 정보를 확인해 주세요.');
    return this.settings.removeMember(req.authenticated, parsed.data[0], parsed.data[1], this.secret(req, res));
  }
}

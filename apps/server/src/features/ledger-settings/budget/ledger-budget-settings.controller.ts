import { BadRequestException, Body, Controller, Delete, Logger, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CARD_DISCOUNT_PERFORMANCE_RULE_VALUES } from '@repo/domain';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../../auth/auth.service';
import { type AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerOkDto, ensureRequestKeySecret, ledgerIdSchema } from '../access/ledger-access.service';

import { LedgerBudgetSettingsService } from './ledger-budget-settings.service';
import {
  categorySettingsSchema,
  createCategorySchema,
  createRecurringRuleSchema,
  disableCategorySchema,
  recurringRuleSettingsSchema,
  reorderCategoriesSchema,
  saveDefaultBudgetsSchema
} from './ledger-budget.dto';

const RECURRING_FIELD_MESSAGES: Record<string, string> = {
  title: '상세내역은 80자 이하로 입력해 주세요.',
  payer: '지급처·사용처는 50자 이하로 입력해 주세요.',
  amount: '금액을 0 이상의 정수로 입력해 주세요.',
  discountAmount: '할인 금액을 0 이상의 정수로 입력해 주세요.',
  cardPoints: '포인트 적립을 0 이상의 정수로 입력해 주세요.',
  discountPerformanceRule: '할인 거래의 카드 실적 반영 방식을 선택해 주세요.',
  ownerMemberId: '구성원 정보를 확인해 주세요.',
  personId: '실사용자 정보를 확인해 주세요.',
  cardId: '결제 카드 정보를 확인해 주세요.',
  assetId: '계좌·자산 정보를 확인해 주세요.',
  fundingAssetId: '송금 계좌를 확인해 주세요.',
  categoryId: '분류 정보를 확인해 주세요.',
  day: '매월 예정일은 1일부터 31일 사이로 입력해 주세요.',
  holidayAdjustment: '주말·공휴일 보정 방식을 확인해 주세요.',
  monthOffset: '예산 반영월 오프셋을 확인해 주세요.',
  incomeType: '고정 수입 유형을 확인해 주세요.',
  incomeDetails: '수입 세무 상세 정보를 확인해 주세요.',
  expenseDetails: '지출 세무 상세 정보를 확인해 주세요.',
  items: '지급·공제 항목 정보를 확인해 주세요.'
};

const formatRecurringValidationMessage = (issues: z.ZodError['issues']): string => {
  const first = issues[0];
  if (!first) return '고정 거래 정보를 확인해 주세요.';
  if (first.code === 'unrecognized_keys') {
    return '지원하지 않는 고정 거래 입력 항목이 포함되어 있습니다.';
  }
  const rootKey = first.path.find((segment): segment is string => typeof segment === 'string');
  return (rootKey && RECURRING_FIELD_MESSAGES[rootKey]) || '고정 거래 정보를 확인해 주세요.';
};

@ApiTags('Ledger categories & recurring rules')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId')
export class LedgerBudgetSettingsController {
  private readonly logger = new Logger(LedgerBudgetSettingsController.name);

  constructor(
    private readonly budget: LedgerBudgetSettingsService,
    private readonly auth: AuthService
  ) {}

  /** 활성 분류들의 기본 예산을 일괄 저장한다. */
  @Patch('categories/default-budgets')
  @ApiOperation({ operationId: 'saveLedgerDefaultBudgets', summary: '분류 기본 예산 일괄 저장' })
  @ApiOkResponse({ type: LedgerOkDto })
  saveDefaultBudgets(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, saveDefaultBudgetsSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('기본 예산 정보를 확인해 주세요.');

    return this.budget.saveDefaultBudgets(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 분류 표시 순서를 일괄 변경한다. */
  @Patch('categories/reorder')
  @ApiOperation({ operationId: 'reorderLedgerCategories', summary: '분류 순서 변경' })
  @ApiOkResponse({ type: LedgerOkDto })
  reorderCategories(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, reorderCategoriesSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('분류 순서 정보를 확인해 주세요.');

    return this.budget.reorderCategories(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 기존 카테고리 및 기본 예산(월별 리비전 포함)을 수정한다. */
  @Patch('categories/:categoryId')
  @ApiOperation({ operationId: 'updateLedgerSettingsCategory', summary: '분류 및 기본 예산 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'type', 'order', 'status', 'defaultBudget'],
      properties: {
        name: { type: 'string' },
        type: { type: 'string', enum: ['consumption', 'saving_investment'] },
        order: { type: 'integer' },
        status: { type: 'string', enum: ['active', 'inactive'] },
        color: { type: 'integer' },
        iconKey: { type: 'string' },
        defaultBudget: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  updateCategory(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('categoryId') categoryId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), categorySettingsSchema]).safeParse([ledgerId, categoryId, body]);
    if (!parsed.success) throw new BadRequestException('분류 정보를 확인해 주세요.');

    return this.budget.updateCategory(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부에 새 소비·저축 카테고리를 추가한다. */
  @Post('categories')
  @ApiOperation({ operationId: 'createLedgerSettingsCategory', summary: '분류 추가' })
  @ApiOkResponse({ type: LedgerOkDto })
  createCategory(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createCategorySchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('분류 정보를 확인해 주세요.');

    return this.budget.createCategory(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 사용 이력이 없는 분류를 삭제한다. */
  @Delete('categories/:categoryId')
  @ApiOperation({ operationId: 'deleteLedgerSettingsCategory', summary: '미사용 분류 삭제' })
  @ApiOkResponse({ type: LedgerOkDto })
  deleteCategory(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('categoryId') categoryId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid()]).safeParse([ledgerId, categoryId]);
    if (!parsed.success) throw new BadRequestException('분류 정보를 확인해 주세요.');

    return this.budget.deleteCategory(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 사용 중인 분류를 비활성화한다. */
  @Post('categories/:categoryId/disable')
  @ApiOperation({ operationId: 'disableLedgerSettingsCategory', summary: '분류 비활성화' })
  @ApiOkResponse({ type: LedgerOkDto })
  disableCategory(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('categoryId') categoryId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), disableCategorySchema]).safeParse([ledgerId, categoryId, body ?? {}]);
    if (!parsed.success) throw new BadRequestException('분류 비활성화 정보를 확인해 주세요.');

    return this.budget.disableCategory(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 기존 고정 수입·지출 규칙을 수정(또는 논리 삭제)하고 리비전을 기록한다. */
  @Patch('recurring-rules/:ruleId')
  @ApiOperation({ operationId: 'updateLedgerSettingsRecurringRule', summary: '고정 수입·지출 규칙 수정' })
  @ApiOkResponse({ type: LedgerOkDto })
  updateRecurringRule(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('ruleId') ruleId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), recurringRuleSettingsSchema]).safeParse([ledgerId, ruleId, body]);
    if (!parsed.success) {
      this.logger.warn(`updateRecurringRule validation failed: ${JSON.stringify(parsed.error.issues)}`);
      throw new BadRequestException(formatRecurringValidationMessage(parsed.error.issues));
    }

    return this.budget.updateRecurringRule(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 새 고정 수입·지출 규칙을 생성한다. */
  @Post('recurring-rules')
  @ApiOperation({ operationId: 'createLedgerSettingsRecurringRule', summary: '고정 수입·지출 규칙 추가' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['kind', 'title', 'payer', 'amount', 'ownerMemberId', 'personId', 'cardId', 'assetId', 'categoryId', 'day', 'monthOffset', 'incomeType'],
      properties: {
        kind: { type: 'string', enum: ['income', 'expense'] },
        title: { type: 'string' },
        payer: { type: 'string', nullable: true },
        amount: { type: 'string', nullable: true },
        ownerMemberId: { type: 'string', format: 'uuid' },
        personId: { type: 'string', format: 'uuid', nullable: true },
        cardId: { type: 'string', format: 'uuid', nullable: true },
        assetId: { type: 'string', format: 'uuid', nullable: true },
        fundingAssetId: { type: 'string', format: 'uuid', nullable: true },
        categoryId: { type: 'string', format: 'uuid', nullable: true },
        day: { type: 'integer', minimum: 1, maximum: 31 },
        holidayAdjustment: { type: 'string', enum: ['none', 'previous_business_day', 'next_business_day'] },
        monthOffset: { type: 'integer', minimum: -12, maximum: 12 },
        incomeType: { type: 'string', nullable: true },
        incomeDetails: { type: 'object', nullable: true },
        discountAmount: { type: 'string', nullable: true },
        cardPoints: { type: 'string', nullable: true },
        performanceIncluded: { type: 'boolean', nullable: true },
        discountPerformanceRule: { type: 'string', enum: [...CARD_DISCOUNT_PERFORMANCE_RULE_VALUES], nullable: true },
        expenseDetails: { type: 'object', nullable: true },
        items: { type: 'array', items: { type: 'object' } },
        applyToExistingMonths: { type: 'boolean' },
        reflectAccountBalance: { type: 'boolean' },
        balanceAccountVersion: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  createRecurringRule(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createRecurringRuleSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) {
      this.logger.warn(`createRecurringRule validation failed: ${JSON.stringify(parsed.error.issues)}`);
      throw new BadRequestException(formatRecurringValidationMessage(parsed.error.issues));
    }

    return this.budget.createRecurringRule(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }
}

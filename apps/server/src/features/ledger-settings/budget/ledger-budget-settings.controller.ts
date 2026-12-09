import { BadRequestException, Body, Controller, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../../auth/auth.service';
import { type AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerOkDto, ensureRequestKeySecret, ledgerIdSchema } from '../access/ledger-access.service';

import { LedgerBudgetSettingsService } from './ledger-budget-settings.service';
import { categorySettingsSchema, createCategorySchema, createRecurringRuleSchema, recurringRuleSettingsSchema } from './ledger-budget.dto';

@ApiTags('Ledger categories & recurring rules')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId')
export class LedgerBudgetSettingsController {
  constructor(
    private readonly budget: LedgerBudgetSettingsService,
    private readonly auth: AuthService
  ) {}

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

  /** 기존 고정 수입·지출 규칙을 수정(또는 논리 삭제)하고 리비전을 기록한다. */
  @Patch('recurring-rules/:ruleId')
  @ApiOperation({ operationId: 'updateLedgerSettingsRecurringRule', summary: '고정 수입·지출 규칙 수정' })
  @ApiOkResponse({ type: LedgerOkDto })
  updateRecurringRule(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('ruleId') ruleId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), recurringRuleSettingsSchema]).safeParse([ledgerId, ruleId, body]);
    if (!parsed.success) throw new BadRequestException('고정 거래 정보를 확인해 주세요.');

    return this.budget.updateRecurringRule(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 새 고정 수입·지출 규칙을 생성한다. */
  @Post('recurring-rules')
  @ApiOperation({ operationId: 'createLedgerSettingsRecurringRule', summary: '고정 수입·지출 규칙 추가' })
  @ApiOkResponse({ type: LedgerOkDto })
  createRecurringRule(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createRecurringRuleSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('고정 거래 정보를 확인해 주세요.');

    return this.budget.createRecurringRule(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }
}

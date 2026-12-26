import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { METAL_UNIT_VALUES, type ExpensePaymentStatusCode } from '@repo/domain';
import { and, eq, isNull } from 'drizzle-orm';

import { DatabaseService } from '../../infra/database/database.service';
import { expenseOccurrences, receivables } from '../../infra/database/schema';
import { AssetsService } from '../assets/assets.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ExpensesService } from '../expenses/expenses.service';
import { FundsService } from '../funds/funds.service';
import { IncomesService } from '../incomes/incomes.service';
import { LedgerAssetSettingsService } from '../ledger-settings/assets/ledger-asset-settings.service';
import { LedgerBudgetSettingsService } from '../ledger-settings/budget/ledger-budget-settings.service';
import { LedgerSettingsQueryService } from '../ledger-settings/ledger-settings-query.service';
import { LedgerMemberSettingsService } from '../ledger-settings/members/ledger-member-settings.service';
import { ReceivablesService } from '../receivables/receivables.service';
import { SettlementMonthlyService } from '../settlement/settlement-monthly.service';

import {
  BATCH_APPLICABLE_ACTION_KINDS,
  type ActionInput,
  type AiActionApplyItemResultDto,
  type AiActionApplyResponseDto,
  type AiActionReviewDto,
  type BatchApplicableActionKind
} from './ai-actions.dto';
import { AiActionsService } from './ai-actions.service';

type Auth = AuthenticatedRequest['authenticated'];

const BATCH_KIND_SET: ReadonlySet<string> = new Set(BATCH_APPLICABLE_ACTION_KINDS);

const executionPriority = (kind: ActionInput['kind']): number => {
  switch (kind) {
    case 'categoryDelete':
    case 'assetDelete':
    case 'cardDelete':
    case 'outsiderDelete':
      return 0;
    case 'categoryEdit':
    case 'assetEdit':
    case 'outsiderEdit':
      return 1;
    case 'categoryRestore':
      return 2;
    case 'categoryCreate':
    case 'assetCreate':
    case 'outsiderCreate':
      return 3;
    default:
      return 4;
  }
};

const isBatchKind = (kind: ActionInput['kind']): kind is BatchApplicableActionKind => BATCH_KIND_SET.has(kind);

/** 사용자가 일괄 검토 화면에서 최종 승인한 AI 작업 목록을 검증 후 순차 적용한다. */
@Injectable()
export class AiActionApplyService {
  constructor(
    private readonly db: DatabaseService,
    private readonly actions: AiActionsService,
    private readonly settingsQuery: LedgerSettingsQueryService,
    private readonly budget: LedgerBudgetSettingsService,
    private readonly settlement: SettlementMonthlyService,
    private readonly expenses: ExpensesService,
    private readonly incomes: IncomesService,
    private readonly assets: AssetsService,
    private readonly assetSettings: LedgerAssetSettingsService,
    private readonly funds: FundsService,
    private readonly receivablesService: ReceivablesService,
    private readonly members: LedgerMemberSettingsService
  ) {}

  async applyBatch(auth: Auth, ledgerId: string, secret: string, requests: ActionInput[]): Promise<AiActionApplyResponseDto> {
    const reviewed = await this.actions.review(auth, ledgerId, secret, requests);
    const results: AiActionApplyItemResultDto[] = requests.map((item, index) => ({
      index,
      kind: item.kind,
      ok: false
    }));

    // 삭제 → 이름 변경 → 복원 → 추가 순으로 실행해 교체 시 이름 충돌을 방지한다.
    const ordered = requests
      .map((input, index) => ({ input, review: reviewed[index], index }))
      .sort((a, b) => executionPriority(a.input.kind) - executionPriority(b.input.kind) || a.index - b.index);

    let appliedCount = 0;
    let failedCount = 0;

    for (const entry of ordered) {
      const { input, review, index } = entry;
      if (!isBatchKind(input.kind)) {
        results[index] = { index, kind: input.kind, ok: false, message: '이 작업은 전용 화면에서 개별 검토해 주세요.' };
        failedCount += 1;
        continue;
      }
      if (!review || review.reason) {
        results[index] = { index, kind: input.kind, ok: false, message: review?.reason ?? '작업을 확인할 수 없어요.' };
        failedCount += 1;
        continue;
      }
      try {
        await this.executeSingle(auth, ledgerId, secret, input, review);
        results[index] = { index, kind: input.kind, ok: true };
        appliedCount += 1;
      } catch (error) {
        const message =
          error instanceof HttpException
            ? error.message
            : error instanceof Error
              ? error.message
              : '작업을 적용하지 못했어요.';
        results[index] = { index, kind: input.kind, ok: false, message };
        failedCount += 1;
      }
    }

    return { appliedCount, failedCount, results };
  }

  private async executeSingle(auth: Auth, ledgerId: string, secret: string, input: ActionInput, review: AiActionReviewDto) {
    switch (input.kind) {
      case 'categoryCreate': {
        if (!review.value) throw new BadRequestException('추가할 분류 이름을 확인해 주세요.');
        await this.budget.createCategory(
          auth,
          ledgerId,
          {
            name: review.value,
            type: review.categoryType ?? 'consumption',
            color: 0,
            iconKey: 'tag',
            defaultBudget: review.defaultBudget ?? '0'
          },
          secret
        );
        return;
      }
      case 'categoryEdit': {
        if (!input.targetId) throw new BadRequestException('수정할 분류를 확인해 주세요.');
        const settings = await this.settingsQuery.get(auth, ledgerId, secret);
        const category = settings.categories.find((c) => c.id === input.targetId);
        if (!category) throw new BadRequestException('수정할 분류를 찾을 수 없어요.');
        const nextName = input.field === 'name' && input.value ? input.value : category.name;
        const nextType = input.categoryType ?? (category.type === 'saving_investment' ? 'saving_investment' : 'consumption');
        const nextBudget = input.defaultBudget ?? category.defaultBudget ?? '0';
        await this.budget.updateCategory(
          auth,
          ledgerId,
          category.id,
          {
            name: nextName,
            type: nextType,
            order: category.order,
            status: category.status === 'inactive' ? 'inactive' : 'active',
            color: category.color,
            iconKey: category.iconKey,
            defaultBudget: nextBudget
          },
          secret
        );
        return;
      }
      case 'categoryDelete': {
        if (!input.targetId) throw new BadRequestException('삭제할 분류를 확인해 주세요.');
        await this.budget.deleteCategory(auth, ledgerId, input.targetId, secret);
        return;
      }
      case 'categoryRestore': {
        if (!input.targetId) throw new BadRequestException('복원할 분류를 확인해 주세요.');
        const settings = await this.settingsQuery.get(auth, ledgerId, secret);
        const category = settings.categories.find((c) => c.id === input.targetId);
        if (!category) throw new BadRequestException('복원할 분류를 찾을 수 없어요.');
        await this.budget.updateCategory(
          auth,
          ledgerId,
          category.id,
          {
            name: category.name,
            type: category.type === 'saving_investment' ? 'saving_investment' : 'consumption',
            order: category.order,
            status: 'active',
            color: category.color,
            iconKey: category.iconKey,
            defaultBudget: category.defaultBudget ?? '0'
          },
          secret
        );
        return;
      }
      case 'defaultBudget': {
        if (!input.targetId || !review.after) throw new BadRequestException('변경할 기본 예산을 확인해 주세요.');
        await this.budget.saveDefaultBudgets(auth, ledgerId, { budgets: [{ categoryId: input.targetId, defaultBudget: review.after }] }, secret);
        return;
      }
      case 'monthlyBudget': {
        if (!input.targetId || !input.month || !review.after) throw new BadRequestException('변경할 월별 예산을 확인해 주세요.');
        const [yearStr, monthStr] = input.month.split('-');
        const year = Number(yearStr);
        const month = Number(monthStr);
        if (!Number.isInteger(year) || !Number.isInteger(month)) throw new BadRequestException('변경할 장부 월을 확인해 주세요.');
        await this.settlement.updateMonthlyBudgets(auth, ledgerId, { year, month, budgets: [{ categoryId: input.targetId, amount: Number(review.after) }] }, secret);
        return;
      }
      case 'ruleEdit':
      case 'ruleDelete': {
        if (!input.targetId) throw new BadRequestException('대상 고정 거래를 확인해 주세요.');
        const settings = await this.settingsQuery.get(auth, ledgerId, secret);
        const rule = settings.recurringRules.find((r) => r.id === input.targetId);
        if (!rule) throw new BadRequestException('고정 거래를 찾을 수 없어요.');
        const nextStatus =
          input.kind === 'ruleDelete'
            ? ('deleted' as const)
            : input.field === 'status' && (input.value === 'active' || input.value === 'paused')
              ? input.value
              : rule.status === 'paused'
                ? ('paused' as const)
                : ('active' as const);
        const nextTitle = (input.field === 'title' || input.field === 'name') && input.value ? input.value : rule.title;
        const nextPayer = input.field === 'payer' && input.value !== null ? input.value : rule.payer;
        const nextAmount = input.field === 'amount' && review.after ? review.after : rule.amount;
        const nextDay = input.field === 'day' && input.value ? Number(input.value) : rule.day;
        const nextCategoryId = input.field === 'categoryId' ? input.value : rule.categoryId;
        const nextAssetId = input.field === 'assetId' ? input.value : input.field === 'cardId' ? null : rule.assetId;
        const nextCardId = input.field === 'cardId' ? input.value : input.field === 'assetId' ? null : rule.cardId;
        const nextStartMonth = input.month ?? rule.startMonth;
        await this.budget.updateRecurringRule(
          auth,
          ledgerId,
          rule.id,
          {
            title: nextTitle,
            payer: nextPayer,
            amount: nextAmount,
            ownerMemberId: rule.ownerMemberId,
            personId: rule.personId,
            cardId: nextCardId,
            assetId: nextAssetId,
            categoryId: nextCategoryId,
            startMonth: nextStartMonth,
            day: nextDay,
            monthOffset: rule.monthOffset,
            incomeType: rule.incomeType,
            status: nextStatus,
            version: rule.version,
            incomeDetails: rule.incomeDetails as never,
            discountAmount: rule.discountAmount,
            cardPoints: rule.cardPoints,
            performanceIncluded: rule.performanceIncluded,
            discountPerformanceRule: rule.discountPerformanceRule,
            expenseDetails: rule.expenseDetails as never,
            items: rule.items.map((item) => ({
              itemType: item.itemType,
              label: item.label,
              amount: item.amount,
              taxClass: item.taxClass === 'taxable' || item.taxClass === 'non_taxable' ? item.taxClass : null,
              templateCode: item.templateCode
            }))
          },
          secret
        );
        return;
      }
      case 'expenseDelete': {
        if (!input.targetId) throw new BadRequestException('삭제할 지출 내역을 확인해 주세요.');
        await this.expenses.deleteExpense(auth, ledgerId, input.targetId, {}, secret);
        return;
      }
      case 'incomeDelete': {
        if (!input.targetId) throw new BadRequestException('삭제할 수입 내역을 확인해 주세요.');
        await this.incomes.deleteIncome(auth, ledgerId, input.targetId, { reflectAccountBalance: false }, secret);
        return;
      }
      case 'assetBalance': {
        if (!input.targetId || review.after == null || !review.version) throw new BadRequestException('변경할 자산 잔액 정보를 확인해 주세요.');
        const metalUnit = review.unit && METAL_UNIT_VALUES.some((u) => u === review.unit) ? (review.unit as (typeof METAL_UNIT_VALUES)[number]) : undefined;
        await this.assets.updateAssetBalance(
          auth,
          ledgerId,
          input.targetId,
          {
            version: review.version,
            ...(review.quantity ? { quantity: review.after, ...(metalUnit ? { quantityUnit: metalUnit } : {}) } : { balance: review.after })
          },
          secret
        );
        return;
      }
      case 'assetCreate': {
        const draft = review.assetDraft;
        if (!draft || !draft.kind || !draft.subtype || !review.value) throw new BadRequestException('추가할 자산 정보를 확인해 주세요.');
        const settings = await this.settingsQuery.get(auth, ledgerId, secret);
        const currency = review.unit && /^[A-Z]{3}$/.test(review.unit) ? review.unit : 'KRW';
        const quantityUnit = review.unit && METAL_UNIT_VALUES.some((u) => u === review.unit) ? (review.unit as (typeof METAL_UNIT_VALUES)[number]) : undefined;
        await this.assetSettings.createAsset(
          auth,
          ledgerId,
          {
            name: review.value,
            institution: draft.institution ?? '',
            ownerMemberId: settings.ledger.memberId,
            kind: draft.kind,
            subtype: draft.subtype,
            balance: draft.balance ?? '0',
            memo: draft.memo ?? '',
            isPrivate: Boolean(draft.isPrivate),
            currency,
            ...(draft.quantity ? { quantity: draft.quantity } : {}),
            ...(quantityUnit ? { quantityUnit } : {})
          },
          secret
        );
        return;
      }
      case 'assetEdit': {
        if (!input.targetId) throw new BadRequestException('수정할 자산을 확인해 주세요.');
        const settings = await this.settingsQuery.get(auth, ledgerId, secret);
        const asset = settings.assets.find((a) => a.id === input.targetId);
        if (!asset) throw new BadRequestException('수정할 자산을 찾을 수 없어요.');
        await this.assetSettings.updateAsset(
          auth,
          ledgerId,
          asset.id,
          {
            name: input.field === 'name' && input.value ? input.value : asset.name,
            institution: input.field === 'institution' ? (input.value ?? '') : asset.institution,
            ownerMemberId: asset.ownerMemberId,
            kind: asset.kind as never,
            subtype: asset.subtype,
            inactive: input.field === 'status' && (input.value === 'active' || input.value === 'inactive') ? input.value === 'inactive' : asset.inactive,
            isPrivate: input.field === 'isPrivate' && (input.value === 'true' || input.value === 'false') ? input.value === 'true' : asset.isPrivate,
            memo: input.field === 'memo' ? (input.value ?? '') : asset.memo,
            version: asset.version
          },
          secret
        );
        return;
      }
      case 'assetDelete': {
        if (!input.targetId) throw new BadRequestException('삭제할 자산을 확인해 주세요.');
        await this.assetSettings.deleteAsset(auth, ledgerId, input.targetId, secret);
        return;
      }
      case 'cardDelete': {
        if (!input.targetId) throw new BadRequestException('삭제할 카드를 확인해 주세요.');
        await this.assetSettings.deleteCard(auth, ledgerId, input.targetId, secret);
        return;
      }
      case 'fundStatus': {
        if (!input.targetId || !input.value || !['paid', 'pending', 'needs_preparation'].includes(input.value)) {
          throw new BadRequestException('변경할 납부 상태를 확인해 주세요.');
        }
        const [occ] = await this.db.orm
          .select({ id: expenseOccurrences.id, version: expenseOccurrences.version })
          .from(expenseOccurrences)
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, input.targetId), isNull(expenseOccurrences.deletedAt)))
          .limit(1);
        if (!occ) throw new BadRequestException('납부 상태를 변경할 지출 내역을 찾을 수 없어요.');
        await this.funds.transitionStatus(
          auth,
          ledgerId,
          {
            targetStatus: input.value as ExpensePaymentStatusCode,
            items: [{ occurrenceId: occ.id, version: occ.version.toString() }]
          },
          secret
        );
        return;
      }
      case 'receive': {
        if (!input.targetId) throw new BadRequestException('입금 처리할 1/N 정산 대상을 확인해 주세요.');
        const [rec] = await this.db.orm
          .select({ id: receivables.id, version: receivables.version, sourceAssetId: receivables.sourceAssetId })
          .from(receivables)
          .where(and(eq(receivables.ledgerId, ledgerId), eq(receivables.id, input.targetId), eq(receivables.state, 'active')))
          .limit(1);
        if (!rec) throw new BadRequestException('입금 처리할 1/N 정산 항목을 찾을 수 없어요.');
        if (!rec.sourceAssetId) throw new BadRequestException('입금 계좌가 지정되지 않아 1/N 정산 화면에서 계좌를 선택해 주세요.');
        await this.receivablesService.bulkReceive(
          auth,
          ledgerId,
          {
            items: [{ receivableId: rec.id, version: rec.version.toString(), depositAccountId: rec.sourceAssetId }],
            applyToBalance: false
          },
          secret
        );
        return;
      }
      case 'outsiderCreate': {
        if (!review.value) throw new BadRequestException('추가할 미참여 구성원 이름을 확인해 주세요.');
        await this.members.addOutsider(auth, ledgerId, review.value, secret);
        return;
      }
      case 'outsiderEdit': {
        if (!input.targetId || !input.value) throw new BadRequestException('수정할 미참여 구성원 정보를 확인해 주세요.');
        await this.members.updateOutsider(auth, ledgerId, input.targetId, input.value, undefined, secret);
        return;
      }
      case 'outsiderDelete': {
        if (!input.targetId) throw new BadRequestException('삭제할 미참여 구성원을 확인해 주세요.');
        await this.members.removeOutsider(auth, ledgerId, input.targetId, secret);
        return;
      }
      default:
        throw new BadRequestException('이 작업은 전용 화면에서 개별 검토해 주세요.');
    }
  }
}

import { BadRequestException } from '@nestjs/common';
import { CARD_DISCOUNT_PERFORMANCE_RULES, type CardDiscountPerformanceRule } from '@repo/domain';
import { and, eq, ne } from 'drizzle-orm';

import type { DatabaseService } from '../../infra/database/database.service';
import { assets, cardConditions, cardPerformanceRules, cards } from '../../infra/database/schema';

export const PAYMENT_ACCOUNT_SUBTYPES = new Set(['bank_account', 'cash']);

export const computeRoundPerformanceAmount = ({
  includeInCardPerformance,
  performanceRuleConfirmed,
  discountPerformanceRule,
  installmentRule,
  isInstallment,
  installmentNo,
  installmentCount,
  installmentPrincipal,
  approvedAmount,
  discountAmount,
  payableAmount
}: {
  includeInCardPerformance: boolean;
  performanceRuleConfirmed: boolean;
  discountPerformanceRule: CardDiscountPerformanceRule | null;
  installmentRule: string | null;
  isInstallment: boolean;
  installmentNo: number;
  installmentCount: number;
  installmentPrincipal: number;
  approvedAmount: number;
  discountAmount: number;
  payableAmount: number;
}): { performanceState: 'included' | 'excluded' | 'unknown'; performanceAmount: number | null } => {
  const actualPaid = Math.max(0, approvedAmount - discountAmount);
  const discountBasis = discountAmount > 0 ? discountPerformanceRule : null;
  if (!includeInCardPerformance || discountBasis === CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED) {
    return { performanceState: 'excluded', performanceAmount: 0 };
  }
  if (!performanceRuleConfirmed && (isInstallment || !(discountAmount > 0 && discountBasis))) {
    return { performanceState: 'unknown', performanceAmount: null };
  }
  if (isInstallment) {
    if (installmentRule === 'monthly_payment') {
      if (discountBasis === CARD_DISCOUNT_PERFORMANCE_RULES.APPROVED_AMOUNT) {
        const safeCount = Math.max(1, installmentCount);
        const base = Math.floor(approvedAmount / safeCount);
        const remainder = approvedAmount % safeCount;
        const grossPrincipal = base + (installmentNo <= remainder ? 1 : 0);
        const fee = Math.max(0, payableAmount - installmentPrincipal);
        return { performanceState: 'included', performanceAmount: grossPrincipal + fee };
      }
      return { performanceState: 'included', performanceAmount: payableAmount };
    }
    if (installmentRule === 'first_month_total' || installmentRule === null) {
      const totalAmount = discountBasis === CARD_DISCOUNT_PERFORMANCE_RULES.APPROVED_AMOUNT ? approvedAmount : actualPaid;
      return { performanceState: 'included', performanceAmount: installmentNo === 1 ? totalAmount : 0 };
    }
    return { performanceState: 'unknown', performanceAmount: null };
  }
  if (discountAmount > 0) {
    if (discountBasis === CARD_DISCOUNT_PERFORMANCE_RULES.APPROVED_AMOUNT) return { performanceState: 'included', performanceAmount: approvedAmount };
    if (discountBasis !== CARD_DISCOUNT_PERFORMANCE_RULES.ACTUAL_PAID) return { performanceState: 'unknown', performanceAmount: null };
    return { performanceState: 'included', performanceAmount: actualPaid };
  }
  return { performanceState: 'included', performanceAmount: actualPaid };
};

export const hasCardPerformanceCondition = (condition: { performancePeriod: string | null; performanceDescription: string | null } | undefined, periods: readonly string[]): boolean =>
  periods.some((period) => period !== 'none') ||
  !(
    condition &&
    (periods.includes('none') ||
      condition.performancePeriod === 'none' ||
      (condition.performancePeriod === 'unknown' && condition.performanceDescription && /(?:실적|이용\s*금액)\s*조건\s*없음/.test(condition.performanceDescription)))
  );

export type ResolvedPaymentMethod =
  | {
      kind: 'card';
      cardId: string;
      assetId: null;
      ownerMemberId: string;
      paymentAssetId: string;
      defaultFundingAssetId: string;
      cardType: 'credit' | 'debit';
      conditionId: string;
      installmentRule: string | null;
      performanceRuleConfirmed: boolean;
      hasPerformanceCondition: boolean;
    }
  | {
      kind: 'asset';
      cardId: null;
      assetId: string;
      ownerMemberId: string;
      paymentAssetId: string;
      defaultFundingAssetId: string;
      subtype: string;
    };

export async function resolvePaymentMethod(
  db: Pick<DatabaseService['orm'], 'select'>,
  ledgerId: string,
  cardId: string | null,
  assetId: string | null,
  existingCardId?: string | null,
  existingAssetId?: string | null
): Promise<ResolvedPaymentMethod> {
  if (cardId) {
    const [cardRow] = await db
      .select()
      .from(cards)
      .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, cardId), ne(cards.status, 'deleted')))
      .limit(1);
    if (!cardRow || (cardRow.status !== 'active' && cardRow.id !== existingCardId)) {
      throw new BadRequestException('결제 카드를 확인할 수 없습니다.');
    }
    const [[condRow], perfRules] = await Promise.all([
      db.select().from(cardConditions).where(eq(cardConditions.id, cardRow.conditionId)).limit(1),
      db.select({ periodType: cardPerformanceRules.periodType }).from(cardPerformanceRules).where(eq(cardPerformanceRules.conditionId, cardRow.conditionId))
    ]);
    const performanceRuleConfirmed = Boolean(
      condRow && (perfRules.length > 0 || condRow.performancePeriod === 'none' || condRow.performancePeriod === 'month' || condRow.performancePeriod === 'quarter')
    );
    return {
      kind: 'card',
      cardId: cardRow.id,
      assetId: null,
      ownerMemberId: cardRow.ownerMemberId,
      paymentAssetId: cardRow.paymentAssetId,
      defaultFundingAssetId: cardRow.fundingAssetId,
      cardType: cardRow.cardType === 'debit' ? 'debit' : 'credit',
      conditionId: cardRow.conditionId,
      installmentRule: condRow?.installmentRule ?? 'first_month_total',
      performanceRuleConfirmed,
      hasPerformanceCondition: hasCardPerformanceCondition(
        condRow,
        perfRules.map((rule) => rule.periodType)
      )
    };
  }

  if (assetId) {
    const [assetRow] = await db
      .select({ id: assets.id, ownerMemberId: assets.ownerMemberId, subtype: assets.subtype, status: assets.status })
      .from(assets)
      .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
      .limit(1);
    if (!assetRow || !PAYMENT_ACCOUNT_SUBTYPES.has(assetRow.subtype) || (assetRow.status !== 'active' && assetRow.id !== existingAssetId)) {
      throw new BadRequestException('결제 수단 자산을 확인할 수 없습니다.');
    }
    return {
      kind: 'asset',
      cardId: null,
      assetId: assetRow.id,
      ownerMemberId: assetRow.ownerMemberId,
      paymentAssetId: assetRow.id,
      defaultFundingAssetId: assetRow.id,
      subtype: assetRow.subtype
    };
  }

  throw new BadRequestException('결제 수단을 선택해 주세요.');
}

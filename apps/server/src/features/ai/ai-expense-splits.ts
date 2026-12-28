import { distributeSplitAdjustmentByWeights } from '@repo/domain';

import type { AiExpenseSplitDto, AiModelDraftItem } from './ai.dto';

/** 영수증의 분류별 금액을 합산하되, 모호한 품목과 불일치 금액은 사용자가 직접 검토한다. */
export function resolveExpenseSplits(raw: Pick<AiModelDraftItem, 'splits' | 'amount' | 'cardDiscount'>, categories: { id: string; name: string }[]) {
  if (!raw.splits?.length) return {};

  const splits: AiExpenseSplitDto[] = [];
  let amount = 0;
  let discount = 0;
  for (const row of raw.splits) {
    const matches = categories.filter((category) => category.name === row.categoryName);
    const category = matches.length === 1 ? matches[0] : null;
    const existing = category && splits.find((split) => split.categoryId === category.id);
    if (existing) {
      existing.amount += row.amount;
      existing.discount += row.discount;
    } else {
      splits.push({ categoryId: category?.id ?? null, categoryName: category?.name ?? null, amount: row.amount, discount: row.discount });
    }
    amount += row.amount;
    discount += row.discount;
  }

  const totalDiscount = raw.cardDiscount ?? 0;
  if (amount === raw.amount && discount === 0 && totalDiscount > 0 && totalDiscount <= amount) {
    const allocation = distributeSplitAdjustmentByWeights(
      totalDiscount,
      splits.map((split) => split.amount),
      true
    );
    return { splits: splits.map((split, index) => ({ ...split, discount: allocation[index] ?? 0 })) };
  }

  const reviewNote =
    amount !== raw.amount
      ? '분류별 금액 합계가 승인금액과 달라요.'
      : discount !== totalDiscount || raw.splits.some((row) => row.discount > row.amount)
        ? '분류별 할인액과 카드 할인액을 확인해 주세요.'
        : undefined;
  return { splits, reviewNote };
}

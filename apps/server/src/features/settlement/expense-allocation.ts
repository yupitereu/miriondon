export type OccurrenceCategorySplit = {
  categoryId: string;
  amount: number;
};

/**
 * Allocates an occurrence's net living expense (`sum(splits) - receivableTargetTotal`) across its category splits
 * using integer won amounts so the allocated sum exactly matches the net living expense, including a negative balance
 * when receivables exceed the expense amount.
 */
export const allocateOccurrenceCategoryExpenses = (splits: OccurrenceCategorySplit[], receivableTargetTotal: number): OccurrenceCategorySplit[] => {
  if (splits.length === 0) return [];
  if (receivableTargetTotal <= 0) return splits;

  const totalNet = splits.reduce((sum, split) => sum + split.amount, 0);
  if (totalNet <= 0) return splits.map((split) => ({ categoryId: split.categoryId, amount: 0 }));

  const livingTotal = totalNet - receivableTargetTotal;
  if (livingTotal === 0) return splits.map((split) => ({ categoryId: split.categoryId, amount: 0 }));
  if (splits.length === 1) return [{ categoryId: splits[0]!.categoryId, amount: livingTotal }];

  const sign = livingTotal < 0 ? -1 : 1;
  const absoluteLivingTotal = Math.abs(livingTotal);
  const totalNetBigInt = BigInt(totalNet);
  const absoluteLivingTotalBigInt = BigInt(absoluteLivingTotal);
  const baseAllocated = splits.map((split, index) => {
    const numerator = BigInt(split.amount) * absoluteLivingTotalBigInt;
    return {
      index,
      categoryId: split.categoryId,
      amount: Number(numerator / totalNetBigInt),
      remainder: numerator % totalNetBigInt
    };
  });

  let remaining = absoluteLivingTotal - baseAllocated.reduce((sum, item) => sum + item.amount, 0);
  if (remaining > 0) {
    const byRemainder = [...baseAllocated].sort((a, b) => (a.remainder > b.remainder ? -1 : a.remainder < b.remainder ? 1 : a.index - b.index));
    for (let i = 0; i < byRemainder.length && remaining > 0; i += 1) {
      byRemainder[i]!.amount += 1;
      remaining -= 1;
    }
  }

  return baseAllocated.map(({ categoryId, amount }) => ({ categoryId, amount: amount * sign }));
};

/** 회수금 배분이 끝난 일별 금액으로 전체와 구성원별 누적선을 같은 기준으로 만든다. */
export const createDailyExpenses = (days: number) => {
  const empty = () => Array.from({ length: days }, (_, index) => ({ day: index + 1, consumptionAmount: 0, savingAmount: 0 }));
  const all = empty();
  const members = new Map<string, typeof all>();
  const accumulate = (daily: typeof all) => {
    let consumptionAmount = 0;
    let savingAmount = 0;
    return daily.map((point) => {
      consumptionAmount += point.consumptionAmount;
      savingAmount += point.savingAmount;
      return { day: point.day, amount: consumptionAmount + savingAmount, consumptionAmount, savingAmount };
    });
  };
  return {
    add(memberId: string, day: number, value: number, consumption: boolean) {
      if (!Number.isInteger(day) || day < 1 || day > days) return;
      const daily = members.get(memberId) ?? empty();
      members.set(memberId, daily);
      for (const point of [all[day - 1]!, daily[day - 1]!]) {
        if (consumption) point.consumptionAmount += value;
        else point.savingAmount += value;
      }
    },
    cumulative() {
      return {
        all: all.some((point) => point.consumptionAmount !== 0 || point.savingAmount !== 0) ? accumulate(all) : [],
        byMemberId: Object.fromEntries(Array.from(members, ([id, daily]) => [id, accumulate(daily)]))
      };
    }
  };
};

export type AccountBalanceDeltaInput = {
  accountId: string;
  accountVersion: string;
  delta: number | string;
};

export type MergedAccountBalanceDelta = {
  accountId: string;
  accountVersion: string;
  delta: number;
};

/** 동일 계좌의 잔액 반영 항목을 합산해 0원이 된 항목을 제외한다. */
export const mergeAccountBalanceDeltas = (items: readonly AccountBalanceDeltaInput[]): MergedAccountBalanceDelta[] => {
  const byAccount = new Map<string, { delta: number; accountVersion: string }>();
  for (const item of items) {
    const parsedDelta = typeof item.delta === 'number' ? item.delta : Number(item.delta) || 0;
    const existing = byAccount.get(item.accountId);
    if (existing) {
      existing.delta += parsedDelta;
    } else {
      byAccount.set(item.accountId, { delta: parsedDelta, accountVersion: item.accountVersion });
    }
  }
  return Array.from(byAccount.entries())
    .filter(([, value]) => value.delta !== 0)
    .map(([accountId, value]) => ({ accountId, delta: value.delta, accountVersion: value.accountVersion }));
};

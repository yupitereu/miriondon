import { ConflictException } from '@nestjs/common';

export type BalanceReflectionInputItem = {
  accountId: string;
  accountVersion: string;
  delta: string;
};

export type AggregatedBalanceReflection = {
  accountId: string;
  accountVersion: bigint;
  netDelta: bigint;
};

/** 동일 계좌의 잔액 반영 요청을 합산하고 버전 충돌 및 0원 항목을 걸러낸다. */
export const aggregateBalanceReflections = (reflections: readonly BalanceReflectionInputItem[]): AggregatedBalanceReflection[] => {
  const aggregated = new Map<string, { accountVersion: bigint; netDelta: bigint }>();
  for (const reflection of reflections) {
    const parsedVersion = BigInt(reflection.accountVersion);
    const parsedDelta = BigInt(reflection.delta);
    const existing = aggregated.get(reflection.accountId);
    if (existing) {
      if (existing.accountVersion !== parsedVersion) {
        throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
      }
      existing.netDelta += parsedDelta;
    } else {
      aggregated.set(reflection.accountId, { accountVersion: parsedVersion, netDelta: parsedDelta });
    }
  }

  return Array.from(aggregated.entries())
    .filter(([, value]) => value.netDelta !== BigInt(0))
    .map(([accountId, value]) => ({ accountId, accountVersion: value.accountVersion, netDelta: value.netDelta }));
};

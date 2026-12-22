import { expect, it } from 'vitest';

import { getAssetExpectedTotals, getAssetProjectedBalance } from './assets-data';

import type { AssetOverviewItemDto } from '@/shared/types';

it('계좌별로 준비금 입출금을 표시하고 생활비 합계에서는 내부 이체만 제외한다', () => {
  const payment = {
    id: 'payment',
    kind: 'cash_account',
    currentValuation: 10000,
    expectedFlows: [
      { direction: 'inflow', transferAccountId: 'source', amount: 5000 },
      { direction: 'outflow', amount: 5000 }
    ]
  } as AssetOverviewItemDto;
  expect(getAssetExpectedTotals(payment)).toEqual({ inflow: 5000, outflow: 5000 });
  expect(getAssetProjectedBalance(payment)).toBe(10000);
  expect(getAssetExpectedTotals(payment, new Set(['source', 'payment']))).toEqual({ inflow: 0, outflow: 5000 });
  expect(getAssetExpectedTotals(payment, new Set(['payment']))).toEqual({ inflow: 5000, outflow: 5000 });
});

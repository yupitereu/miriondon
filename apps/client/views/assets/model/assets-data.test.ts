import { expect, it } from 'vitest';

import { getAssetExpectedTotals, getAssetProjectedBalance, groupAssetExpectedFlows } from './assets-data';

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

it('동일 회차의 준비금 입금과 납부 출금은 화면 표시용으로 한 건으로 묶고 나머지 항목은 유지한다', () => {
  const result = groupAssetExpectedFlows([
    {
      id: 'transfer-in-occ-1',
      direction: 'inflow',
      kind: 'fund-reserve',
      label: 'KB국민은행 · 신용대출 이자',
      subLabel: '직장인우대통장에서 입금 · 12.31 납부',
      amount: 190175,
      transferAccountId: 'source'
    },
    {
      id: 'occ-occ-1',
      direction: 'outflow',
      kind: 'fund-reserve',
      label: 'KB국민은행 · 신용대출 이자',
      subLabel: '12.31 납부',
      amount: 190175
    },
    {
      id: 'occ-occ-2',
      direction: 'outflow',
      kind: 'fund-reserve',
      label: '관리비',
      subLabel: '12.31 납부',
      amount: 100000
    }
  ]);

  expect(result).toEqual([
    {
      id: 'occ-occ-1',
      label: 'KB국민은행 · 신용대출 이자',
      subLabel: '직장인우대통장에서 입금 · 12.31 납부',
      inflowAmount: 190175,
      outflowAmount: 190175
    },
    {
      id: 'occ-occ-2',
      label: '관리비',
      subLabel: '12.31 납부',
      inflowAmount: null,
      outflowAmount: 100000
    }
  ]);
});

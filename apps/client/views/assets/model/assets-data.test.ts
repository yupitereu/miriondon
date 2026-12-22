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

it('같은 신용카드와 출금일의 예정 내역이 2건 이상이면 결제대금 아코디언 그룹으로 묶고 합계를 분리 계산한다', () => {
  const result = groupAssetExpectedFlows([
    {
      id: 'transfer-in-occ-1',
      direction: 'inflow',
      kind: 'fund-reserve',
      label: '쿠팡',
      subLabel: '생활비통장에서 입금 · 01.15 납부',
      amount: 30000,
      transferAccountId: 'source',
      cardId: 'card-1',
      cardName: '현대카드',
      dueDate: '2027-01-15'
    },
    {
      id: 'occ-occ-1',
      direction: 'outflow',
      kind: 'fund-reserve',
      label: '쿠팡',
      subLabel: '01.15 납부',
      amount: 30000,
      cardId: 'card-1',
      cardName: '현대카드',
      dueDate: '2027-01-15'
    },
    {
      id: 'occ-occ-2',
      direction: 'outflow',
      kind: 'fund-reserve',
      label: '스타벅스',
      subLabel: '01.15 납부',
      amount: 10000,
      cardId: 'card-1',
      cardName: '현대카드',
      dueDate: '2027-01-15'
    },
    {
      id: 'occ-occ-3',
      direction: 'outflow',
      kind: 'fund-reserve',
      label: '배달의민족',
      subLabel: '01.20 납부',
      amount: 20000,
      cardId: 'card-2',
      cardName: '국민카드',
      dueDate: '2027-01-20'
    }
  ]);

  expect(result).toEqual([
    {
      id: 'card-group-card-1:2027-01-15:pay',
      label: '현대카드 결제대금',
      subLabel: '01.15 납부 · 2건',
      inflowAmount: 30000,
      outflowAmount: 40000,
      children: [
        {
          id: 'occ-occ-1',
          label: '쿠팡',
          subLabel: '생활비통장에서 입금 · 01.15 납부',
          inflowAmount: 30000,
          outflowAmount: 30000
        },
        {
          id: 'occ-occ-2',
          label: '스타벅스',
          subLabel: '01.15 납부',
          inflowAmount: null,
          outflowAmount: 10000
        }
      ]
    },
    {
      id: 'occ-occ-3',
      label: '배달의민족',
      subLabel: '01.20 납부',
      inflowAmount: null,
      outflowAmount: 20000
    }
  ]);
});

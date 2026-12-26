import { ConflictException } from '@nestjs/common';

import { aggregateBalanceReflections } from '../../infra/database/balance-reflections';

import { groupConfirmations, resolveConfirmation } from './confirmations.calculator';

const entry = {
  status: 'pending',
  kind: 'expense' as const,
  id: 'a',
  cardId: 'card',
  ownerMemberId: 'owner-1',
  date: '2026-12-10',
  title: '예시 카드 결제대금',
  detailTitle: '스타벅스',
  transactionDate: '2026-11-20',
  installmentNo: null,
  memo: '커피',
  userMemberId: 'member-1',
  accountId: '1',
  amount: '400',
  version: '1'
};
const entries = [
  entry,
  { ...entry, id: 'b', status: 'needs_preparation', amount: '500', detailTitle: '쿠팡', transactionDate: '2026-11-25', installmentNo: 2, memo: null, userMemberId: 'member-2' },
  { ...entry, id: 'c', date: '2026-12-11' },
  { ...entry, id: 'd', date: '2026-12-12' },
  { ...entry, id: 'e', date: '2026-11-01', kind: 'income' as const, cardId: undefined, detailTitle: undefined, transactionDate: undefined, memo: undefined, userMemberId: undefined, amount: '1000' }
];
const groups = groupConfirmations(entries, '2026-12-11', Buffer.alloc(32));
const tokens = groups.map((group) => group.item.token);
it('오늘과 미래 내역을 제외하고 카드 대금은 출금일과 계좌별로 묶으며 지출 상세 내역을 최신 사용일 순으로 포함한다', () => {
  expect(groups[0]?.item).toMatchObject({
    preparationCount: 1,
    pendingCount: 1,
    details: [
      { id: 'b', title: '쿠팡', date: '2026-11-25', amount: '500', status: 'needs_preparation', installmentNo: 2, memo: null, userMemberId: 'member-2' },
      { id: 'a', title: '스타벅스', date: '2026-11-20', amount: '400', status: 'pending', installmentNo: null, memo: '커피', userMemberId: 'member-1' }
    ]
  });
  expect(groups[1]?.item.details).toBeUndefined();
  expect(groups.map((group) => group.item.amount)).toEqual(['900', '1000']);
  expect(groupConfirmations([entry, { ...entry, id: 'b', accountId: '2' }, { ...entry, id: 'c', date: '2026-11-10' }], '2026-12-11', Buffer.alloc(32))).toHaveLength(3);
});
it('선택 계좌에만 입출금 순액을 적용하고 미선택 거래를 제외한다', () => {
  const { input, deposits } = resolveConfirmation(groups, { tokens, accounts: [{ id: '1', version: '2' }] });
  expect(input.items).toHaveLength(2);
  expect(deposits).toHaveLength(1);
  expect(aggregateBalanceReflections(input.balanceReflections!)).toEqual([{ accountId: '1', accountVersion: BigInt(2), netDelta: BigInt(100) }]);
  expect(resolveConfirmation(groups, { tokens: tokens.slice(1), accounts: [] }).input).toEqual({ targetStatus: 'paid', items: [], balanceReflections: [] });
});
it('중복 요청 항목과 확인 후 달라진 카드 대금을 거부한다', () => {
  expect(() => resolveConfirmation(groups, { tokens: [...tokens, ...tokens], accounts: [] })).toThrow(ConflictException);
  expect(() => resolveConfirmation(groupConfirmations(entries.slice(1), '2026-12-11', Buffer.alloc(32)), { tokens, accounts: [] })).toThrow(ConflictException);
});

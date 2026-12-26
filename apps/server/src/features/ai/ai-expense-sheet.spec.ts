import { expenseSheetPlan, expenseSheetRows, reconcileExpenseRows } from './ai-expense-sheet';
import { AiToolsService } from './ai-tools.service';
import { aiModelDraftItemSchema } from './ai.dto';

const draft = (title: string, amount: number, method: string | null = null, owner: string | null = null) =>
  aiModelDraftItemSchema.parse({
    kind: 'expense',
    date: '2026-03-21',
    title,
    amount,
    memberName: '가족',
    categoryName: '생활',
    paymentOwnerName: owner,
    paymentMethodName: method,
    memo: null,
    status: null,
    suspectedDuplicateIds: null,
    payer: null,
    incomeType: null
  });
it('실사용자와 회차 원금은 유지하고 최초 승인액을 추산하지 않는다', () => {
  const rows = expenseSheetRows(
    [
      ['거래일', '거래처', '사용자', '결제금액', '회차', '기간', '통계제외', '지불상태'],
      ['21', '상점', '친구', '1,500', '3', '4', 'Y', 'Y']
    ],
    's'
  );
  expect(reconcileExpenseRows([draft('상점', 6000)], rows, '통계제외 전액 사용자 정산 회수 완료. 지불상태 Y 납부 대기')).toMatchObject([
    {
      amount: null,
      installmentPrincipal: 1500,
      installmentRound: 3,
      installmentMonths: 4,
      memberName: '친구',
      status: 'pending',
      recoveries: [{ memberName: '친구', amount: 1500, receivedAmount: 1500 }]
    }
  ]);
  expect(reconcileExpenseRows([draft('상점', 6000)], rows, '등록')[0]?.recoveries).toBeUndefined();
});
it('원거래와 금액이 맞는 음수 회수행은 지출로 중복 반영하지 않는다', () => {
  const rows = expenseSheetRows(
    [
      ['거래일', '거래처', '사용자', '금액'],
      ['21', '식당', '나', '8000'],
      ['21', '가', '가', '-3000'],
      ['21', '나', '나', '-5000']
    ],
    's'
  );
  const result = reconcileExpenseRows(
    rows.map((r) => draft(r.title, Math.abs(r.amount))),
    rows,
    '식당 아래 음수 두 건은 정산 회수 완료'
  );
  expect(result).toHaveLength(1);
  expect(result[0]?.recoveries).toMatchObject([
    { memberName: '가', receivedAmount: 3000 },
    { memberName: '나', receivedAmount: 5000 }
  ]);
});
it('동명 카드와 현금은 명시한 소유자만 연결하고 실사용자는 유지한다', async () => {
  const owners = ['a', 'b'];
  const where = jest
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(owners.map((id) => ({ id: 'card-' + id, ownerMemberId: id, displayNameCipher: '공용카드', cardType: 'credit' })))
    .mockResolvedValueOnce(owners.map((id) => ({ id: 'asset-' + id, ownerMemberId: id, nameCipher: '현금', kind: 'asset' })))
    .mockReturnValueOnce({ limit: async () => [] });
  const query = { from: jest.fn().mockReturnThis(), leftJoin: jest.fn().mockReturnThis(), innerJoin: jest.fn().mockReturnThis(), where };
  const unused = {} as never;
  const service = new AiToolsService({ orm: { select: () => query } } as never, unused, unused, unused, unused, unused, unused, unused, unused, unused);
  Object.assign(service, {
    loadMemberNamesMap: async () => ({
      memberRows: [...owners, 'c'].map((id) => ({ id, status: id === 'c' ? 'unjoined' : 'joined' })),
      memberNames: new Map([
        ['a', '첫째'],
        ['b', '둘째'],
        ['c', '가족']
      ])
    }),
    decryptText: (...args: unknown[]) => args.at(-1) ?? null
  });
  const results = await service.resolveDrafts(
    'ledger',
    Buffer.alloc(32),
    'a',
    ['공용카드', '현금'].flatMap((method) => ['둘째', null].map((owner) => draft('상점', 1200, method, owner))),
    true
  );
  expect(results.map((r) => [r.memberId, r.cardId, r.assetId])).toEqual([
    ['c', 'card-b', null],
    ['c', null, null],
    ['c', null, 'asset-b'],
    ['c', null, null]
  ]);
});

it('간소화 응답은 원본 행을 보존하고 중복·초과 정산과 잘못된 날짜는 일반 처리로 돌린다', () => {
  const rows = expenseSheetRows(
    [
      ['거래일', '거래처', '금액', '사용자', '상세내역', '회차', '기간', '통계제외', '지불상태'],
      ['2', '상점', '5000', '가족', '물품', '2', '3', 'Y', 'Y'],
      ['3', '식당', '7000', '본인'],
      ['3', '친구', '-7000', '친구'],
      ['5', '다른 거래', '-10', '지인']
    ],
    'sheet'
  );
  const request = '2026년 3월 지출 기록. 통계제외 전액 사용자 정산. 식당 음수 정산 회수 완료. 지불상태 Y 납부 대기';
  const context = { categories: ['생활'], cards: [], assets: [] };
  const plan = expenseSheetPlan(rows, request, context, null)!;
  const links = [{ expense: 1, recovery: 2 }];
  const output = { fallback: false, items: [{ id: 0, category: 0, method: -1 }], links };
  const decoded = plan.decode(output)!;
  const drafts = reconcileExpenseRows(
    decoded.drafts.map((d) => aiModelDraftItemSchema.parse(d)),
    rows,
    request
  );
  expect(drafts).toMatchObject([
    { title: '상점', memo: '물품', memberName: '가족', date: '2026-03-02', amount: null, installmentRound: 2, installmentPrincipal: 5000, status: 'pending', recoveries: [{ receivedAmount: 5000 }] },
    { title: '식당', recoveries: [{ memberName: '친구', receivedAmount: 7000 }] },
    { title: '다른 거래', amount: null }
  ]);
  expect(plan.decode({ ...output, links: [...links, ...links] })).toBeUndefined();
  expect(plan.decode({ ...output, items: [...output.items, ...output.items] })).toBeUndefined();
  expect(plan.decode({ ...output, fallback: true })).toBeUndefined();
  expect(expenseSheetPlan([{ ...rows[0]!, date: '31' }], '2026년 2월 지출 등록', context, null)).toBeUndefined();
  expect(expenseSheetPlan(rows, '2026년 3월 지출 등록하고 자산 잔액도 확인해줘', context, null)).toBeUndefined();
  expect(expenseSheetPlan(rows, '2026년 3월 고정 지출 등록', context, null)).toBeUndefined();
});

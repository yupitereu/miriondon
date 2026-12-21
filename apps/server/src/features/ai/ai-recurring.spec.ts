import { AiToolsService, groupRecurringCandidates } from './ai-tools.service';
import { aiModelDraftItemSchema } from './ai.dto';

const sample = { title: '급여', payer: '회사', category: 'employment', method: '급여계좌', member: '나', amount: 2900, date: '2027-01-25', identity: 'a' };
const raw = {
  kind: 'income',
  date: null,
  title: '급여',
  payer: '회사',
  incomeType: 'employment',
  amount: 2900,
  memberName: null,
  categoryName: null,
  paymentMethodName: '급여계좌',
  memo: null,
  status: null,
  suspectedDuplicateIds: null,
  recurring: { day: 31, startMonth: '2026-12', monthOffset: 1 },
  incomeItems: [
    { itemType: 'payment', label: '기본급', amount: 3000, taxClass: 'taxable' },
    { itemType: 'deduction', label: '보험료', amount: 100, taxClass: null }
  ]
};
it('다른 두 달 이상 반복된 거래만 묶고 동명이인·동일 표시 계좌를 구별한다', () => {
  const old = { ...sample, date: '2026-12-25' };
  expect(groupRecurringCandidates([sample, sample, { ...old, identity: 'b' }])).toEqual([]);
  expect(groupRecurringCandidates([{ ...sample, items: raw.incomeItems }, old])).toMatchObject([{ months: 2, count: 2, latestItems: raw.incomeItems }]);
});
it('고정 수입의 말일·익월 예산과 명세를 보존하고 범위를 벗어난 일정은 거부한다', () => {
  expect(aiModelDraftItemSchema.parse(raw)).toMatchObject(raw);
  for (const change of [{ day: 32 }, { day: 0 }, { monthOffset: -1 }, { startMonth: '2026-13' }])
    expect(aiModelDraftItemSchema.safeParse({ ...raw, recurring: { ...raw.recurring, ...change } }).success).toBe(false);
  expect(aiModelDraftItemSchema.safeParse({ ...raw, incomeItems: [{ ...raw.incomeItems[1], amount: -1 }] }).success).toBe(false);
});
it('반복 후보 조회 범위가 연도를 넘어가고 다른 가계부 지정과 초과 기간을 거절한다', async () => {
  const unused = {} as never;
  const service = new AiToolsService(unused, unused, unused, unused, unused, unused, unused, unused, unused, unused);
  const getIncomes = jest.fn().mockResolvedValue({ items: [] });
  Object.assign(service, { getIncomes });
  const input = { year: 2027, month: 1, kind: 'income', months: 3 };
  const run = (args: object) => service.executeTool(unused, 'ledger', Buffer.alloc(32), 'secret', 'get_recurring_candidates', JSON.stringify(args));
  await expect(run({ ...input, ledgerId: 'other' })).resolves.toHaveProperty('error');
  await expect(run({ ...input, months: 13 })).resolves.toHaveProperty('error');
  expect(getIncomes).not.toHaveBeenCalled();
  await expect(run(input)).resolves.toMatchObject({ range: { start: '2026-11-01', end: '2027-01-01' }, candidates: [] });
});

it('고정 규칙은 일반 거래 조회 없이 해석하고 지급·공제 합계가 다르면 검토를 요청한다', async () => {
  const rows = jest
    .fn()
    .mockResolvedValueOnce([{ id: 'cat', name: '통신비' }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id: 'bank', nameCipher: '급여계좌', kind: 'asset' }]);
  const query = { from: jest.fn().mockReturnThis(), leftJoin: jest.fn().mockReturnThis(), where: rows };
  const unused = {} as never;
  const service = new AiToolsService({ orm: { select: () => query } } as never, unused, unused, unused, unused, unused, unused, unused, unused, unused);
  Object.assign(service, { loadMemberNamesMap: async () => ({ memberRows: [{ id: 'me', status: 'joined' }], memberNames: new Map([['me', '나']]) }), decryptText: () => '급여계좌' });
  const drafts = await service.resolveDrafts(
    'ledger',
    Buffer.alloc(32),
    'me',
    [
      aiModelDraftItemSchema.parse({ ...raw, amount: 5000 }),
      aiModelDraftItemSchema.parse({ ...raw, kind: 'expense', payer: '통신사', title: '인터넷', categoryName: '통신비', incomeItems: null, recurring: { day: null, startMonth: null, monthOffset: 0 } })
    ],
    true
  );
  expect(rows).toHaveBeenCalledTimes(3);
  expect(drafts[0]).toMatchObject({ assetId: 'bank', memberId: 'me', amount: 2900, reviewNote: expect.stringContaining('실수령액'), recurring: raw.recurring });
  expect(drafts[1]).toMatchObject({ categoryId: 'cat', missingFields: ['day'], recurring: { day: null, startMonth: expect.stringMatching(/^\d{4}-\d{2}$/), monthOffset: 0 } });
  expect(drafts[1]?.duplicateCandidates).toBeUndefined();
});

it('고정 지출은 시작월 미지정 시 금월을 기본값으로 채우고 0원 변동 금액도 허용한다', async () => {
  const rows = jest
    .fn()
    .mockResolvedValueOnce([{ id: 'cat', name: '주거/통신' }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id: 'bank', nameCipher: '생활비통장', kind: 'asset' }]);
  const query = { from: jest.fn().mockReturnThis(), leftJoin: jest.fn().mockReturnThis(), where: rows };
  const unused = {} as never;
  const service = new AiToolsService({ orm: { select: () => query } } as never, unused, unused, unused, unused, unused, unused, unused, unused, unused);
  Object.assign(service, { loadMemberNamesMap: async () => ({ memberRows: [{ id: 'me', status: 'joined' }], memberNames: new Map([['me', '나']]) }), decryptText: () => '생활비통장' });
  const drafts = await service.resolveDrafts(
    'ledger',
    Buffer.alloc(32),
    'me',
    [
      aiModelDraftItemSchema.parse({
        ...raw,
        kind: 'expense',
        payer: '아파트관리비',
        title: '관리비',
        amount: 0,
        categoryName: '주거/통신',
        paymentMethodName: '생활비통장',
        incomeItems: null,
        recurring: { day: 24, startMonth: null, monthOffset: 0 }
      })
    ],
    true
  );
  expect(drafts[0]).toMatchObject({
    amount: 0,
    categoryId: 'cat',
    assetId: 'bank',
    recurring: { day: 24, startMonth: expect.stringMatching(/^\d{4}-\d{2}$/), monthOffset: 0 },
    missingFields: []
  });
});

it('조회한 외화 지출을 고정 지출로 만들면 원본 승인액과 카드·분류·사용자·예정일을 유지한다', async () => {
  const id = 'eb2ee22d-9eb2-4946-8f44-5a27a29b385d';
  const expense = {
    id: 'exp',
    merchantCipher: 'OpenAI',
    memoCipher: '11달러',
    transactionDate: '2026-11-19',
    approvedAmountCipher: '15400',
    discountAmountCipher: '400',
    cardPointsCipher: '120',
    cardId: 'card',
    assetId: null,
    userMemberId: 'user',
    ownerMemberId: 'me'
  };
  const occurrence = { id, budgetMonth: '2026-12-01', payableCipher: '15000', performanceState: 'included' };
  const category = { id: 'cat', name: '구독료' };
  const card = { id: 'card', displayNameCipher: '생활카드' };
  const results = [
    [
      { occurrence, expense },
      { occurrence: { ...occurrence, id: 'unrelated' }, expense: { ...expense, memoCipher: '다른 결제' } }
    ],
    [category],
    [card],
    [],
    [{ id: 'split', occurrenceId: id, categoryId: 'cat', grossCipher: '15400' }],
    [category],
    [card],
    []
  ];
  const select = () => {
    const result = results.shift();
    return {
      from() {
        return this;
      },
      innerJoin() {
        return this;
      },
      leftJoin() {
        return this;
      },
      where() {
        return Object.assign(Promise.resolve(result), { orderBy: () => ({ limit: async () => result }) });
      }
    };
  };
  const unused = {} as never;
  const service = new AiToolsService({ orm: { select } } as never, unused, unused, unused, unused, unused, unused, unused, unused, unused);
  Object.assign(service, {
    loadMemberNamesMap: async () => ({ memberRows: [{ id: 'user', status: 'joined' }], memberNames: new Map([['user', '가족']]) }),
    decryptText: (...args: unknown[]) => args.at(-1) ?? null
  });
  const sources = new Map();
  const key = Buffer.alloc(32);
  const result = await service.executeTool(unused, 'ledger', key, 'secret', 'get_expenses', JSON.stringify({ query: '11달러', startDate: '2000-01-01' }), sources);
  expect(result).toMatchObject({ count: 1, items: [{ id, merchant: 'OpenAI', memo: '11달러' }] });
  expect([...sources.keys()]).toEqual([id]);
  const draft = aiModelDraftItemSchema.parse({
    ...raw,
    kind: 'expense',
    title: 'OpenAI 11달러',
    payer: null,
    incomeItems: null,
    amount: 11,
    sourceExpenseId: id,
    recurring: { day: null, startMonth: null, monthOffset: 0 }
  });
  const drafts = await service.resolveDrafts('ledger', key, 'me', [draft, { ...draft, recurring: { day: 5, startMonth: '2027-01', monthOffset: 0 } }], false, [], sources);
  expect(drafts[0]).toMatchObject({
    title: 'OpenAI',
    payer: 'OpenAI',
    amount: 15400,
    categoryId: 'cat',
    categoryName: '구독료',
    memberId: 'user',
    cardId: 'card',
    paymentMethodName: '생활카드',
    cardDiscount: 400,
    cardPoints: 120,
    includeInCardPerformance: true,
    recurring: { day: 19, startMonth: '2026-12' },
    missingFields: []
  });
  expect(drafts[1]?.recurring).toMatchObject({ day: 5, startMonth: '2027-01' });
});

it('기존 수입을 고정 수입으로 전환할 때 원본의 입금일·익월 예산·구성원·계좌·명세를 보존한다', async () => {
  const id = 'ab2ee22d-9eb2-4946-8f44-5a27a29b385d';
  const row = {
    id,
    titleCipher: '급여',
    payerCipher: '회사',
    paymentDate: '2026-12-23',
    budgetMonth: '2027-01-01',
    attributionMonth: '2026-12-01',
    assetId: 'bank',
    ownerMemberId: 'user',
    incomeType: 'employment'
  };
  const account = { id: 'bank', nameCipher: '급여계좌', kind: 'asset' };
  const items = [
    ['payment', '기본급', '3000', 'base-pay'],
    ['payment', '기타', '-200', null],
    ['deduction', '보험료', '100', null]
  ].map(([itemType, labelCipher, amountCipher, templateCode], index) => ({
    id: String(index),
    incomeId: id,
    itemType,
    labelCipher,
    amountCipher,
    templateCode,
    taxClassCipher: itemType === 'payment' ? 'taxable' : null
  }));
  const results = [[row, { ...row, id: 'other', payerCipher: '다른 곳' }], [account], items, [{ id: 'details', incomeId: id, employmentTypeCipher: '상용근로자' }], [], [], [account]];
  const select = () => {
    const result = results.shift();
    return {
      from() {
        return this;
      },
      leftJoin() {
        return this;
      },
      where() {
        return Object.assign(Promise.resolve(result), { orderBy: () => Object.assign(Promise.resolve(result), { limit: async () => result }) });
      }
    };
  };
  const unused = {} as never;
  const service = new AiToolsService({ orm: { select } } as never, unused, unused, unused, unused, unused, unused, unused, unused, unused);
  Object.assign(service, {
    loadMemberNamesMap: async () => ({ memberRows: [{ id: 'user', status: 'joined' }], memberNames: new Map([['user', '가족']]) }),
    decryptText: (...args: unknown[]) => args.at(-1) ?? null
  });
  const sources = new Map();
  const key = Buffer.alloc(32);
  const result = await service.executeTool(unused, 'ledger', key, 'secret', 'get_incomes', JSON.stringify({ query: '회-사 급여', year: 2027, month: 1 }), new Map(), sources);
  expect(result).toMatchObject({ count: 1, items: [{ id, netAmount: 2700 }] });
  expect([...sources.keys()]).toEqual([id]);
  const draft = aiModelDraftItemSchema.parse({
    ...raw,
    title: '틀린 이름',
    payer: null,
    incomeItems: null,
    incomeType: null,
    amount: 1,
    sourceIncomeId: id,
    recurring: { day: null, startMonth: null, monthOffset: 0 }
  });
  const drafts = await service.resolveDrafts('ledger', key, 'me', [draft], false, [], new Map(), sources);
  expect(drafts[0]).toMatchObject({
    title: '급여',
    payer: '회사',
    incomeType: 'employment',
    amount: 2700,
    memberId: 'user',
    assetId: 'bank',
    paymentMethodName: '급여계좌',
    incomeDetails: { employment: '상용근로자' },
    recurring: { day: 23, startMonth: '2026-12', monthOffset: 1 },
    missingFields: [],
    incomeItems: [
      { templateCode: 'base-pay', taxClass: 'taxable', amount: 3000 },
      { label: '기타', amount: -200 },
      { itemType: 'deduction', amount: 100 }
    ]
  });
});

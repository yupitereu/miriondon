import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { AssetsService } from '../assets/assets.service';
import { ExpensesService } from '../expenses/expenses.service';
import { FundsService } from '../funds/funds.service';
import { InstallmentsService } from '../installments/installments.service';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { LedgerSettingsQueryService } from '../ledger-settings/ledger-settings-query.service';
import { LedgerMemberSettingsService } from '../ledger-settings/members/ledger-member-settings.service';
import { LedgerPlanService } from '../ledger-settings/plan/ledger-plan.service';
import { ReceivablesService } from '../receivables/receivables.service';
import { SettlementMonthlyService } from '../settlement/settlement-monthly.service';

import { actionPermission, changeAmount, describeActionReply, mergeIncomeChanges } from './ai-action-policy';
import { type ActionInput, type ActionKind } from './ai-actions.dto';
import { AiActionsService, collectActionTargets } from './ai-actions.service';
import { normalizeAssetCreation } from './ai-asset-draft';
import { casualNotice, prefersCasual } from './ai-reply';

const id = '12345678-1234-4123-8123-123456789012';
const request = (kind: ActionKind, patch: Partial<ActionInput> = {}): ActionInput => ({ kind, targetId: id, month: null, value: null, mode: null, unit: null, ...patch });

it('실행 전 안내는 작업 종류와 실제 검토 가능한 건수를 반영한다', () => {
  const asset = { ...request('assetCreate', { value: '골드투자통장' }), label: '자산·부채 추가' };
  const deletion = { ...request('ledgerDelete'), label: '가계부 삭제' };
  expect(describeActionReply([asset])).toContain('‘골드투자통장’ 자산을 추가할 준비가 됐어요. 아직 저장되지 않았어요.');
  expect(describeActionReply([deletion])).toContain('아직 삭제되지 않았어요');
  expect(describeActionReply([asset, { ...deletion, reason: '권한이 없어요.' }])).toContain('2건 중 1건');
});

describe('꿀이 작업 사전 검사', () => {
  const get = jest.fn();
  const getPlan = jest.fn().mockResolvedValue({ plan: 'plus', seatLimit: 6 });
  const states = jest.fn();
  const getMonthly = jest.fn();
  const getFunds = jest.fn();
  const checkLinks = jest.fn();
  const access = jest.fn();
  const select = jest.fn();
  const getLedgerMonthKeys = jest.fn();

  const checkInstallmentDeletion = jest.fn();
  let actions: AiActionsService;
  const review = (items: ActionInput[], targets?: Map<string, Map<string, string | undefined>>) => actions.review({} as never, 'ledger', 'secret', items, targets);

  beforeAll(async () => {
    const app = await Test.createTestingModule({
      providers: [
        AiActionsService,
        { provide: LedgerMonthsService, useValue: { getLedgerMonthKeys } },
        { provide: CryptoService, useValue: { decrypt: (_key: Buffer, value: string) => value, keyVersion: () => 1 } },
        ...[ExpensesService, ReceivablesService].map((provide) => ({ provide, useValue: {} })),
        { provide: LedgerPlanService, useValue: { getPlan } },
        { provide: SettlementMonthlyService, useValue: { getMonthly } },
        { provide: FundsService, useValue: { getFunds } },
        { provide: LedgerAccessService, useValue: { resolve: access } },
        { provide: DatabaseService, useValue: { orm: { select, transaction: (run: (tx: object) => unknown) => run({}) } } },
        { provide: LedgerSettingsQueryService, useValue: { get } },
        { provide: LedgerMemberSettingsService, useValue: { checkOutsiderLinks: checkLinks } },
        { provide: AssetsService, useValue: { getAssetStates: states } },
        { provide: InstallmentsService, useValue: { checkInstallmentDeletion } }
      ]
    }).compile();
    actions = app.get(AiActionsService);
  });
  const asset = { id, name: '테스트 잔액', ownerMemberId: 'me', version: '2', kind: 'liability', subtype: 'loan', inactive: true };
  const settings = {
    ledger: { role: 'owner', id: 'ledger', memberId: 'me' },
    assets: [asset],
    cards: [],
    members: [],
    outsiders: [{ id }],
    categories: [{ id, status: 'active', name: '예시', hasTransactions: true }],
    recurringRules: []
  };
  beforeEach(() => {
    get.mockResolvedValue(settings);
    states.mockResolvedValue([{ id, balance: '5000000', version: '2' }]);
  });
  it('말투는 공통 규칙 우선이며 지정하지 않은 경우에는 반말을 강제하지 않는다', () => {
    expect(prefersCasual({ shared: '반말로 간결하게', personal: '존댓말로' })).toBe(true);
    expect(prefersCasual({ shared: '존댓말로', personal: '반말로' })).toBe(false);
    expect(prefersCasual({ shared: '반말 금지' })).toBe(false);
    expect(prefersCasual()).toBe(false);
    expect(casualNotice('‘좋아요’ 내역이 있어요.\n| 좋아요 | 10원 |')).toBe('‘좋아요’ 내역이 있어.\n| 좋아요 | 10원 |');
    expect(casualNotice('변경할 수 있어요. 날짜를 알려 주세요.')).toBe('변경할 수 있어. 날짜를 알려 줘.');
  });
  const income = { id, budgetMonth: '2026-12-01', paymentDate: '2099-12-25', status: 'pending', payerCipher: '테스트 회사', titleCipher: '테스트건' };
  const received = request('incomeEdit', { field: 'status', value: 'received' });
  const setupIncome = () => {
    access.mockResolvedValue({ key: Buffer.alloc(32), nameVersion: 1 });
    select.mockReturnValue({
      from: () => ({
        where: () =>
          Object.assign(
            Promise.resolve([
              { id, amount: '100000', type: 'payment' },
              { id, amount: '5000', type: 'deduction' }
            ]),
            { limit: async () => [income] }
          )
      })
    });
  };
  it('선입금 일자와 상태를 한 건으로 검증하고 장부 월을 유지한다', async () => {
    setupIncome();
    const edits = mergeIncomeChanges([received, request('incomeEdit', { field: 'paymentDate', value: '2020-12-18' })], '', '2020-12-18');
    expect(edits).toEqual(mergeIncomeChanges([received], '오늘 선입금 받았어. 반영해줘', '2020-12-18'));
    const [item] = await review(edits, new Map([['get_incomes', new Map([[id, '테스트건']])]]));
    expect(item?.reason).toBeUndefined();
    expect(item).toMatchObject({
      month: '2026-12',
      paymentDate: '2020-12-18',
      previousPaymentDate: '2099-12-25',
      previousStatus: 'pending',
      value: 'received',
      payer: '테스트 회사',
      netAmount: '95000'
    });
    expect((await review(edits))[0]).toEqual(item);
  });
  it('미래 예정 건의 실제 수령일이 불명확하거나 유효하지 않으면 먼저 질문한다', async () => {
    setupIncome();
    const rows = await review([received, { ...received, paymentDate: '2025-02-29' }, { ...received, paymentDate: '2099-12-24' }], new Map([['get_incomes', new Map([[id, undefined]])]]));
    expect(rows.every((row) => row.needsInput)).toBe(true);
    expect(rows[0]?.reason).toContain('실제로 받은 날짜');
    expect((await review([request('incomeEdit', { field: 'paymentDate', value: '2099-12-27' })]))[0]).toMatchObject({ paymentDate: '2099-12-27', previousStatus: 'pending' });
  });
  it('대상을 특정하지 못하면 조회한 수입 후보만 번호로 안내한다', async () => {
    const targets = new Map();
    collectActionTargets(targets, 'get_incomes', {
      items: [id, '12345678-1234-4123-8123-123456789013'].map((key, index) => ({ id: key, title: '급여', payer: '테스트 회사', status: 'pending', paymentDate: '2026-12-25', netAmount: 1000 + index }))
    });
    const [item] = await review([{ ...received, targetId: null }], targets);
    expect(item?.needsInput).toBe(true);
    expect(item?.reason).toContain('2. 2026-12-25 · 급여 · 테스트 회사 · 1,001원');
    expect(item?.reason).not.toContain(id);
  });
  it('기존 카드 지출은 적립 포인트 지정만 허용하고 현금 거래는 거절한다', async () => {
    access.mockResolvedValue({ key: Buffer.alloc(32), nameVersion: 1 });
    const expense = { id, cardId: id as string | null, transactionDate: '2026-12-03', merchantCipher: 'G마켓' };
    select.mockReturnValue({ from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => [{ month: '2026-12-01', expense }] }) }) }) });
    const edit = request('expenseEdit', { field: 'cardPoints', value: '3286', mode: 'set' });
    expect((await review([edit]))[0]).toMatchObject({ field: 'cardPoints', value: '3286', month: '2026-12' });
    expect((await review([{ ...edit, value: '1,300P' }]))[0]?.value).toBe('1300');
    for (const value of ['0', '4050', '6000']) expect((await review([{ ...edit, value }]))[0]?.reason).toBeUndefined();
    for (const value of ['-1', '1.5', '300원']) expect((await review([{ ...edit, value }]))[0]?.reason).toContain('적립 포인트');
    expect((await review([{ ...edit, mode: 'add' }]))[0]?.reason).toContain('적립 포인트');
    expense.cardId = null;
    expect((await review([edit]))[0]?.reason).toContain('카드로 결제');
  });
  it('사용 중인 카드만 결제수단으로 제안하고, 분류 삭제 대안은 사용 중지가 가능한 경우만 안내한다', async () => {
    get.mockResolvedValue({ ...settings, cards: [{ id, status: 'active', name: '생활비 카드' }], categories: [...settings.categories, { id: 'other', status: 'active' }] });
    access.mockResolvedValue({ key: Buffer.alloc(32), nameVersion: 1 });
    select.mockReturnValue({
      from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => [{ month: '2026-12-01', expense: { id, transactionDate: '2026-12-01', merchantCipher: '가게' } }] }) }) })
    });
    const edit = request('expenseEdit', { field: 'cardId', value: id });
    const [card, category] = await review([edit, request('categoryDelete')]);
    expect(card?.label).toContain('가게 → 생활비 카드');
    expect(category?.reason).toContain('사용을 중지');
    get.mockResolvedValue({ ...settings, cards: [{ id, status: 'inactive' }] });
    expect((await review([edit]))[0]?.reason).toContain('사용 중인 결제 카드');
  });
  it('고정 지출은 다음 생성월부터만 바뀌며 이미 생성된 월에는 대안을 제시한다', async () => {
    get.mockResolvedValue({ ...settings, recurringRules: [{ id, title: '월세', kind: 'expense', amount: '300000' }] });
    getLedgerMonthKeys.mockResolvedValue({ createdMonthKeys: ['2026-12'] });
    const rows = await review(['2026-12', '2027-01', '2027-02'].map((month) => request('ruleEdit', { field: 'amount', month, value: '20000', mode: 'add' })));
    expect(rows[0]?.reason).toContain('따로 수정');
    expect(rows[1]?.reason).toBeUndefined();
    expect(rows[1]?.after).toBe('320000');
    expect(rows[2]?.reason).toContain('예약');
  });
  it.each(['ledgerDelete', 'transferOwner', 'trial', 'planChange', 'planCancel', 'charge', 'taxToggle'] as const)('%s는 관리자도 실행할 수 없다', (kind) => {
    expect(actionPermission(kind, 'admin')).toContain('소유자');
    expect(actionPermission(kind, 'owner')).toBeUndefined();
  });
  it('ledgerEdit는 소유자와 관리자만 실행할 수 있다', () => {
    expect(actionPermission('ledgerEdit', 'owner')).toBeUndefined();
    expect(actionPermission('ledgerEdit', 'admin')).toBeUndefined();
    expect(actionPermission('ledgerEdit', 'member')).toBeDefined();
  });
  it('골드투자통장 추가에 잘못 분리된 보유량은 하나의 신규 자산으로 검토한다', async () => {
    get.mockResolvedValue({ ...settings, ledger: { ...settings.ledger, memberId: id } });
    const create = request('assetCreate', { targetId: null, value: '국민은행 골드투자통장' });
    const change = request('assetBalance', { value: '0.43', unit: 'g', mode: 'set' });
    const text = '국민은행에 골드투자통장이 있어. 0.43g보유중이야. 자산으로 추가해줘.';
    for (const inputs of [[create, change], [create], [change], [create, { ...change, targetId: null }]]) {
      const rows = await review(normalizeAssetCreation(inputs, text), new Map());
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        kind: 'assetCreate',
        targetId: null,
        value: '골드투자통장',
        unit: 'g',
        assetDraft: { kind: 'investment', subtype: 'gold_account', institution: '국민은행', quantity: '0.43', balance: null }
      });
      expect(rows[0]?.reason).toBeUndefined();
    }
    expect(normalizeAssetCreation([create, change], text + ' 기존 골드바는 1돈으로 변경해줘.')).toEqual([create, change]);
  });

  it.each([
    ['신한은행 실버리슈 0.43g', 'investment', 'silver_account', '0.43', 'g'],
    ['실버바 1.25kg', 'other_asset', 'physical_silver', '1.25', 'kg'],
    ['은 현물 2돈', 'other_asset', 'physical_silver', '2', '돈'],
    ['골드바 1kg', 'other_asset', 'physical_gold', '1', 'kg']
  ])('%s의 금속·형태·단위를 구별한다', async (text, kind, subtype, quantity, unit) => {
    get.mockResolvedValue({ ...settings, ledger: { ...settings.ledger, memberId: id } });
    const rows = await review(normalizeAssetCreation([request('assetCreate', { targetId: null })], text + ' 자산으로 추가해줘'), new Map());
    expect(rows[0]).toMatchObject({ kind: 'assetCreate', unit, assetDraft: { kind, subtype, quantity } });
    expect(rows[0]?.reason).toBeUndefined();
  });
  it('금속이 모호한 묶음 이름만 말하면 귀금속을 임의 선택하지 않는다', async () => {
    const rows = await review(normalizeAssetCreation([request('assetCreate', { value: '기념품' })], '금/은 현물 1kg 자산 추가'), new Map());
    expect(rows[0]?.needsInput).toBe(true);
    expect(rows[0]?.reason).toContain('금과 은');
  });
  it('보유량 누락과 명시한 0을 구별하고 재검사에서도 단위와 소수점 정밀도를 확인한다', async () => {
    get.mockResolvedValue({ ...settings, ledger: { ...settings.ledger, memberId: id } });
    const gold = request('assetCreate', {
      targetId: null,
      value: '골드바',
      unit: '돈',
      assetDraft: { kind: null, subtype: 'physical_gold', institution: null, balance: null, quantity: null, memo: null }
    });
    const rows = await review([gold, ...['0', '0.0000001'].map((quantity) => ({ ...gold, assetDraft: { ...gold.assetDraft!, quantity } }))], new Map());
    expect(rows[0]?.needsInput).toBe(true);
    expect(rows[0]?.reason).toContain('보유량');
    expect(rows[1]?.reason).toBeUndefined();
    expect(rows[2]?.needsInput).toBe(true);
    expect((await review([{ ...gold, unit: null }]))[0]?.reason).toContain('단위');
  });

  it('대상·값 누락은 질문으로, 권한·삭제 제한은 차단 사유로 분리한다', async () => {
    const targets = new Map([
      ['categories', new Map([[id, '예시']])],
      ['assets', new Map([[id, '통장']])]
    ]);
    const rows = await review(
      [
        request('categoryCreate'),
        request('categoryEdit'),
        request('assetEdit'),
        request('monthlyBudget'),
        request('incomeDelete', { targetId: null }),
        request('aiPersonal'),
        request('categoryDelete'),
        request('ledgerLeave')
      ],
      targets
    );
    expect(rows.map((r) => !!r.needsInput)).toEqual([true, true, true, true, true, true, false, false]);
    expect(rows.every((r) => r.reason)).toBe(true);
  });

  it('이메일·규칙·플랜·충전 수량이 없을 때만 질문하고 권한이 없으면 먼저 차단한다', async () => {
    const requests = [request('invite', { value: '민구' }), request('aiShared'), request('planChange'), request('charge')];
    const rows = await review(requests, new Map());
    expect(rows.every((r) => r.needsInput)).toBe(true);
    expect(rows[0]?.reason).toContain('이메일');
    const complete = await review(
      [
        request('invite', { value: '민구', inviteEmail: 'person@example.com' }),
        request('aiShared', { value: '원 단위로 표시' }),
        request('planChange', { value: 'family' }),
        request('charge', { value: '500' })
      ],
      new Map()
    );
    expect(complete.every((r) => !r.reason)).toBe(true);
    get.mockResolvedValue({ ...settings, ledger: { ...settings.ledger, role: 'member' } });
    expect((await review(requests, new Map())).every((r) => r.reason && !r.needsInput)).toBe(true);
  });

  it('새 분류는 요청한 유형과 예산을 함께 보존하고 빠뜨린 필드는 기본값으로 채운다', async () => {
    const rows = await review([
      request('categoryCreate', { targetId: null, value: '여행', categoryType: 'saving_investment', defaultBudget: '150000' }),
      request('categoryCreate', { targetId: null, value: '간식' })
    ]);
    expect(rows[0]).toMatchObject({ field: 'name', value: '여행', categoryType: 'saving_investment', defaultBudget: '150000' });
    expect(rows[1]).toMatchObject({ field: 'name', value: '간식', categoryType: 'consumption', defaultBudget: '0' });
  });
  it('중복 분류나 잘못된 예산은 추가 화면을 제안하지 않는다', async () => {
    const rows = await review([request('categoryCreate', { value: '예시' }), request('categoryCreate', { value: '여행', defaultBudget: '-100' })]);
    expect(rows[0]?.reason).toContain('이미');
    expect(rows[1]?.reason).toContain('예산');
  });
  it('금액 변경과 삭제 불가 항목을 분리하고 확인 전에는 아무것도 쓰지 않는다', async () => {
    const rows = await review([request('assetBalance', { value: '1000000', mode: 'subtract' }), request('categoryDelete'), request('ledgerLeave')]);
    expect(rows[0]).toMatchObject({ before: '5000000 원', after: '4000000', version: '2' });
    expect(rows[1]?.reason).toContain('거래 내역');
    expect(rows[2]?.reason).toContain('소유자');
  });
  it('현재 조회에 없는 ID와 다른 종류의 ID를 거부한다', async () => {
    const targets = new Map<string, Map<string, string | undefined>>();
    collectActionTargets(targets, 'get_ledger_settings', { assets: [{ id }] });
    const [allowed, denied] = await review([request('assetEdit', { field: 'name', value: '새 이름' }), request('categoryEdit')], targets);
    expect(allowed?.reason).toBeUndefined();
    expect(denied?.reason).toContain('대상');
  });
  it('공통 설정과 개인 설정, 본인과 타인의 자산 관리 권한을 구분한다', async () => {
    get.mockResolvedValue({ ...settings, ledger: { role: 'member', memberId: 'other' } });
    const rows = await review([request('aiPersonal', { value: '간결하게' }), request('aiShared'), request('assetEdit'), request('monthlyBudget')]);
    expect(rows.map((r) => !!r.reason)).toEqual([false, true, true, true]);
  });
  it('예전 상태 요청은 복원하되 이름으로 입력한 active는 보존한다', async () => {
    const rows = await review([request('assetEdit', { value: 'active' }), request('assetEdit', { field: 'name', value: 'active' }), request('assetEdit', { field: 'status', value: 'inactive' })]);
    expect(rows[0]?.field).toBe('status');
    expect(rows[0]?.reason).toBeUndefined();
    expect(rows[1]?.field).toBe('name');
    expect(rows[2]?.reason).toContain('이미 사용 중지');
  });
  it('잔액이 남은 자산의 사용 중지와 이미 사용 중인 카드의 재사용을 막는다', async () => {
    get.mockResolvedValue({ ...settings, assets: [{ ...asset, inactive: false }], cards: [{ id, status: 'active' }] });
    const rows = await review([request('assetEdit', { field: 'status', value: 'inactive' }), request('cardEdit', { field: 'status', value: 'active' })]);
    expect(rows[0]?.reason).toContain('잔액');
    expect(rows[1]?.reason).toContain('이미 사용 중');
  });
  it('잔액이 남았거나 연결된 자산은 삭제할 수 없고, 잔액이 0인 사용 중 자산과 사용 중 카드는 바로 삭제할 수 있다', async () => {
    get.mockResolvedValue({ ...settings, assets: [{ ...asset, inactive: false }], cards: [{ id, status: 'active' }] });
    const rowsWithBalance = await review([request('assetDelete'), request('cardDelete')]);
    expect(rowsWithBalance[0]?.reason).toContain('잔액');
    expect(rowsWithBalance[1]?.reason).toBeUndefined();
    states.mockResolvedValue([{ id, balance: '0', version: '2' }]);
    expect((await review([request('assetDelete')]))[0]?.reason).toBeUndefined();
    get.mockResolvedValue({ ...settings, cards: [{ paymentAssetId: id }] });
    expect((await review([request('assetDelete')]))[0]?.reason).toContain('카드');
    get.mockResolvedValue({ ...settings, recurringRules: [{ assetId: id }] });
    expect((await review([request('assetDelete')]))[0]?.reason).toContain('고정 거래');
  });
  it('비공개 자산 전환 시 본인 소유와 연결 카드·고정거래 없음을 검증한다', async () => {
    get.mockResolvedValue({ ...settings, assets: [{ ...asset, isPrivate: false, ownerMemberId: 'me' }], cards: [], recurringRules: [] });
    expect((await review([request('assetEdit', { field: 'isPrivate', value: 'true' })]))[0]?.reason).toBeUndefined();

    get.mockResolvedValue({ ...settings, assets: [{ ...asset, isPrivate: false, ownerMemberId: 'other' }], cards: [], recurringRules: [] });
    expect((await review([request('assetEdit', { field: 'isPrivate', value: 'true' })]))[0]?.reason).toContain('본인 명의');

    get.mockResolvedValue({ ...settings, assets: [{ ...asset, isPrivate: false, ownerMemberId: 'me' }], cards: [{ paymentAssetId: id }], recurringRules: [] });
    expect((await review([request('assetEdit', { field: 'isPrivate', value: 'true' })]))[0]?.reason).toContain('카드');

    get.mockResolvedValue({ ...settings, assets: [{ ...asset, isPrivate: false, ownerMemberId: 'me' }], cards: [], recurringRules: [{ fundingAssetId: id }] });
    expect((await review([request('assetEdit', { field: 'isPrivate', value: 'true' })]))[0]?.reason).toContain('고정 거래');

    get.mockResolvedValue({ ...settings, assets: [{ ...asset, isPrivate: true, ownerMemberId: 'me' }], cards: [], recurringRules: [] });
    expect((await review([request('assetEdit', { field: 'isPrivate', value: 'true' })]))[0]?.reason).toContain('이미 비공개');
    expect((await review([request('assetEdit', { field: 'isPrivate', value: 'false' })]))[0]?.reason).toBeUndefined();
  });
  it('미참여 구성원과 할부의 실제 삭제 제한 사유를 보존하고 키를 지운다', async () => {
    const key = Buffer.from('test');
    access.mockResolvedValue({ key, nameVersion: 1 });
    checkLinks.mockRejectedValue(new ConflictException('연결된 자산이 있어요.'));
    checkInstallmentDeletion.mockRejectedValue(new ConflictException('납부한 회차가 있어요.'));
    const rows = await review([request('outsiderDelete'), request('installmentDelete')]);
    expect(rows.map((r) => r.reason)).toEqual(['연결된 자산이 있어요.', '납부한 회차가 있어요.']);
    expect(key.every((b) => b === 0)).toBe(true);
  });
  it('월별 예산과 최초 이월금은 각 장부의 금액을 기준으로 증감한다', async () => {
    get.mockResolvedValue({ ...settings, ledger: { ...settings.ledger, firstMonth: '2026-01' } });
    getMonthly.mockResolvedValue({ createdMonths: [1, 12], hasMonthBudgets: true, categories: [{ id, budget: 500 }], initialCarryover: { categories: [{ id, amount: -200 }] } });
    const change = { month: '2026-12', mode: 'add' as const, value: '100' };
    const rows = await review([request('monthlyBudget', change), request('carryover', change)]);
    expect(rows.map((r) => [r.month, r.after])).toEqual([
      ['2026-12', '600'],
      ['2026-01', '-100']
    ]);
  });
  it('카드사 결제일과 체크카드의 결제일 제한을 구분한다', async () => {
    get.mockResolvedValue({ ...settings, cards: [{ id, cardType: 'credit', issuer: 'BC카드' }], cardPaymentDaysByIssuer: { BC바로카드: [12] } });
    const change = request('cardEdit', { field: 'day', value: '15' });
    expect((await review([change]))[0]?.reason).toContain('카드사');
    get.mockResolvedValue({ ...settings, cards: [{ id, cardType: 'debit' }] });
    expect((await review([change]))[0]?.reason).toContain('체크카드');
  });
  it('미생성 월의 기본 예산을 실제 월별 예산으로 사용하지 않는다', async () => {
    getMonthly.mockResolvedValue({ createdMonths: [11], hasMonthBudgets: true, categories: [{ id, budget: 500 }] });
    expect((await review([request('monthlyBudget', { month: '2026-12', mode: 'set', value: '100' })]))[0]?.reason).toContain('생성');
  });
  it('여러 출금 계좌가 연결된 보정 요청은 첫 계좌를 임의로 열지 않는다', async () => {
    get.mockResolvedValue({ ...settings, assets: [{ ...asset, subtype: 'bank_account', inactive: false }] });
    getFunds.mockResolvedValue({ accounts: [{ id }], items: ['a', 'b'].map((fundingAssetId) => ({ paymentAssetId: id, status: 'needs_preparation', fundingAssetId })), adjustments: [] });
    expect((await review([request('fundAdjustment', { month: '2026-12' })]))[0]?.reason).toContain('여러 개');
  });
  it('시세 자산에는 원화 금액 대신 일치하는 보유 단위만 증감한다', async () => {
    get.mockResolvedValue({ ...settings, assets: [{ ...asset, subtype: 'physical_gold' }] });
    states.mockResolvedValue([{ id, balance: null, quantity: '0.1', quantityUnit: 'g', version: '2' }]);
    const rows = await review(['g', '돈', '원'].map((unit) => request('assetBalance', { mode: 'add', value: '0.2', unit })));
    expect(rows[0]?.after).toBe('0.3');
    expect(rows.slice(1).every((row) => !!row.reason)).toBe(true);
  });
  it('원화 정수 및 보유량 정밀도, 음수와 범위 초과를 검증한다', () => {
    expect(changeAmount('1', '0.1', 'set', false)).toBeNull();
    expect(changeAmount('1', '2', 'subtract', false)).toBe('-1');
    expect(changeAmount('1', '2', 'subtract', true)).toBeNull();
    expect(changeAmount('1', '-2', 'subtract', false)).toBeNull();
    expect(changeAmount('999999999999999', '1', 'add', false)).toBeNull();
    expect(changeAmount('999999999999998.999999', '0.000001', 'add', true)).toBe('999999999999999');
  });
});

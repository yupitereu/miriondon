import { describe, expect, it } from 'vitest';

import { prepareExpenseSaveReflectionPlan } from './expenseSaveReflection';
import type { ExpenseFormDraft, ResolvedPaymentMethod } from './types';

import type { AssetStates } from '@/entities/asset';
import type { ExpenseAccountOptionDto } from '@/shared/types';

const cardMethod: ResolvedPaymentMethod = {
  key: 'card:card-1',
  kind: 'card',
  cardType: 'credit',
  cardId: 'card-1',
  assetId: null,
  ownerMemberId: 'member-1',
  paymentAssetId: 'asset-pay',
  defaultFundingAssetId: 'asset-fund',
  label: '테스트 카드',
  performanceRuleConfirmed: true,
  installmentRule: 'first_month_total'
};

const accounts: ExpenseAccountOptionDto[] = [
  {
    id: 'asset-fund',
    name: '생활비 통장',
    kind: 'asset',
    subtype: 'bank_account',
    status: 'active',
    valuationMode: 'manual',
    ownerMemberId: 'member-1'
  },
  {
    id: 'asset-pay',
    name: '카드 결제 계좌',
    kind: 'asset',
    subtype: 'bank_account',
    status: 'active',
    valuationMode: 'manual',
    ownerMemberId: 'member-1'
  },
  {
    id: 'asset-living2',
    name: '비상금 통장',
    kind: 'asset',
    subtype: 'bank_account',
    status: 'active',
    valuationMode: 'manual',
    ownerMemberId: 'member-1'
  }
];

const assetStates: AssetStates = {
  'asset-fund': { id: 'asset-fund', balance: '500000', principal: null, quantity: null, quantityUnit: null, version: '1' },
  'asset-pay': { id: 'asset-pay', balance: '100000', principal: null, quantity: null, quantityUnit: null, version: '2' },
  'asset-living2': { id: 'asset-living2', balance: '300000', principal: null, quantity: null, quantityUnit: null, version: '3' }
};

const makeInstallmentDraft = (overrides: Partial<ExpenseFormDraft> = {}): ExpenseFormDraft => ({
  mode: 'edit',
  id: 'occ-1',
  expenseId: 'exp-1',
  version: '1',
  sourceKind: 'manual',
  sourceRuleId: null,
  viewedMonth: { year: 2026, month: 12 },
  paymentAmount: 300000,
  cardDiscount: 0,
  discountPerformanceRule: null,
  cardPoints: 0,
  splits: [{ id: 's-1', categoryId: 'cat-1', amount: 100000, discount: 0, installmentFee: 0 }],
  merchant: '노트북 할부',
  memo: '',
  paymentMethodKey: 'card:card-1',
  transactionDate: new Date(2026, 11, 13),
  paymentPlan: 'installment',
  installmentType: 'interest-free',
  installmentMonths: 3,
  installmentRound: 1,
  installmentPrincipal: 100000,
  installmentFee: 0,
  userMemberId: 'member-1',
  paymentStatus: '납부 대기',
  fundingAssetId: 'asset-fund',
  includeInCardPerformance: true,
  recoveries: [],
  ...overrides
});

describe('prepareExpenseSaveReflectionPlan', () => {
  it('prepares balance and adjustment options when editing a pending installment round 1 amount', async () => {
    const prevDraft = makeInstallmentDraft({ installmentPrincipal: 100000 });
    const savedDraft = makeInstallmentDraft({
      installmentPrincipal: 120000,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 120000, discount: 0, installmentFee: 0 }]
    });

    const plan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods: [cardMethod],
      accounts,
      assetStates,
      isEdit: true,
      loadAdjustments: async () => []
    });

    expect(plan).not.toBeNull();
    expect(plan?.description).toBe('변경된 금액이나 결제 수단에 맞춰 계좌 잔액 또는 조정 금액에 반영해 주세요.');
    expect(plan?.items).toHaveLength(1);
    expect(plan?.items[0]?.id).toBe('expense-body');
    expect(plan?.items[0]?.amount).toBe(20000);
    expect(plan?.items[0]?.previews).toEqual([
      { accountId: 'asset-fund', accountName: '생활비 통장', isCash: false, assetKind: 'asset', badge: '−20,000원', before: 500000, delta: -20000 },
      { accountId: 'asset-pay', accountName: '카드 결제 계좌', isCash: false, assetKind: 'asset', badge: '+20,000원', before: 100000, delta: 20000 }
    ]);
    expect(plan?.items[0]?.adjustmentOption?.previews[0]).toMatchObject({
      assetId: 'asset-pay',
      delta: 20000
    });

    const balanceResult = plan!.resolveSelection({
      balanceIds: ['expense-body'],
      adjustmentIds: [],
      accountOverrides: {}
    });
    expect(balanceResult.balanceReflections).toEqual([
      { accountId: 'asset-fund', delta: -20000, accountVersion: '1' },
      { accountId: 'asset-pay', delta: 20000, accountVersion: '2' }
    ]);
    expect(balanceResult.adjustmentReflections).toEqual([]);

    const adjustmentResult = plan!.resolveSelection({
      balanceIds: [],
      adjustmentIds: ['expense-body'],
      accountOverrides: {}
    });
    expect(adjustmentResult.balanceReflections).toEqual([]);
    expect(adjustmentResult.adjustmentReflections).toEqual([{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', delta: 20000 }]);
  });

  it('applies existing transfer adjustment when transitioning installment round from needs_preparation to pending', async () => {
    const prevDraft = makeInstallmentDraft({ paymentStatus: '납부 준비', installmentPrincipal: 100000 });
    const savedDraft = makeInstallmentDraft({ paymentStatus: '납부 대기', installmentPrincipal: 100000 });

    const plan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods: [cardMethod],
      accounts,
      assetStates,
      isEdit: true,
      loadAdjustments: async () => [{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', amount: '-20000' }]
    });

    expect(plan).not.toBeNull();
    expect(plan?.items[0]?.transferAdjustment).toEqual({
      paymentAssetId: 'asset-pay',
      baseAmount: 100000,
      adjustmentsBySourceId: { 'asset-fund': -20000 }
    });

    const resolved = plan!.resolveSelection({
      balanceIds: ['expense-body'],
      adjustmentIds: [],
      accountOverrides: {}
    });
    expect(resolved.balanceReflections).toEqual([
      { accountId: 'asset-fund', delta: -80000, accountVersion: '1' },
      { accountId: 'asset-pay', delta: 80000, accountVersion: '2' }
    ]);
    expect(resolved.adjustmentReflections).toEqual([{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', delta: 20000 }]);
  });

  it('opens reflection modal with defaultUnchecked when fundingAssetId equals paymentAssetId and allows override (E6-2)', async () => {
    const prevDraft = makeInstallmentDraft({ paymentStatus: '납부 준비', fundingAssetId: 'asset-pay', installmentPrincipal: 100000 });
    const savedDraft = makeInstallmentDraft({ paymentStatus: '납부 대기', fundingAssetId: 'asset-pay', installmentPrincipal: 100000 });

    const plan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods: [cardMethod],
      accounts,
      assetStates,
      isEdit: true,
      loadAdjustments: async () => []
    });

    expect(plan).not.toBeNull();
    expect(plan?.items[0]?.defaultChecked).toBe(false);
    expect(plan?.items[0]?.accountSelector).toBeDefined();

    const resolvedWithOverride = plan!.resolveSelection({
      balanceIds: ['expense-body'],
      adjustmentIds: [],
      accountOverrides: { 'expense-body': 'asset-fund' }
    });
    expect(resolvedWithOverride.balanceReflections).toEqual([
      { accountId: 'asset-fund', delta: -100000, accountVersion: '1' },
      { accountId: 'asset-pay', delta: 100000, accountVersion: '2' }
    ]);
  });

  it('handles negative delta and adjustment option when reducing pending installment amount (E6-3)', async () => {
    const prevDraft = makeInstallmentDraft({ paymentStatus: '납부 대기', installmentPrincipal: 100000 });
    const savedDraft = makeInstallmentDraft({
      paymentStatus: '납부 대기',
      installmentPrincipal: 80000,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 80000, discount: 0, installmentFee: 0 }]
    });

    const plan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods: [cardMethod],
      accounts,
      assetStates,
      isEdit: true,
      loadAdjustments: async () => []
    });

    expect(plan).not.toBeNull();
    expect(plan?.items[0]?.adjustmentOption?.previews[0]).toMatchObject({ assetId: 'asset-pay', delta: -20000 });

    const adjResolved = plan!.resolveSelection({
      balanceIds: [],
      adjustmentIds: ['expense-body'],
      accountOverrides: {}
    });
    expect(adjResolved.adjustmentReflections).toEqual([{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', delta: -20000 }]);
  });

  it('syncs fundingAssetId on rollback from pending to needs_preparation when account is overridden (E6-4)', async () => {
    const prevDraft = makeInstallmentDraft({ paymentStatus: '납부 대기', fundingAssetId: 'asset-pay', installmentPrincipal: 100000 });
    const savedDraft = makeInstallmentDraft({ paymentStatus: '납부 준비', fundingAssetId: 'asset-pay', installmentPrincipal: 100000 });

    const plan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods: [cardMethod],
      accounts,
      assetStates,
      isEdit: true,
      loadAdjustments: async () => []
    });

    expect(plan?.description).toBe('실제 금액을 반환 계좌로 옮겼다면 계좌 잔액에 반영하고, 추후 옮길 금액을 조정하고 싶다면 조정 금액에 반영해 주세요.');

    const resolved = plan!.resolveSelection({
      balanceIds: [],
      adjustmentIds: ['expense-body'],
      accountOverrides: { 'expense-body': 'asset-fund' }
    });
    expect(resolved.effectiveDraft.fundingAssetId).toBe('asset-fund');
    expect(resolved.adjustmentReflections).toEqual([{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', delta: -100000 }]);
  });

  it('merges expense body and recovery balance deltas for the same account (E6-6)', async () => {
    const prevDraft = makeInstallmentDraft({
      paymentStatus: '납부 준비',
      installmentPrincipal: 100000,
      recoveries: []
    });
    const savedDraft = makeInstallmentDraft({
      paymentStatus: '납부 대기',
      installmentPrincipal: 100000,
      recoveries: [
        {
          id: 'rec-1',
          counterpartyMemberId: 'member-2',
          counterpartyName: '',
          isCustomPerson: false,
          targetAmount: 30000,
          receivedAmount: 30000,
          depositAccountId: 'asset-fund'
        }
      ]
    });

    const plan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods: [cardMethod],
      accounts,
      assetStates,
      isEdit: true,
      loadAdjustments: async () => []
    });

    expect(plan?.items).toHaveLength(2);
    const resolved = plan!.resolveSelection({
      balanceIds: ['expense-body', 'recovery:asset-fund'],
      adjustmentIds: [],
      accountOverrides: {}
    });
    expect(resolved.balanceReflections).toEqual([
      { accountId: 'asset-fund', delta: -70000, accountVersion: '1' },
      { accountId: 'asset-pay', delta: 100000, accountVersion: '2' }
    ]);
  });

  it('supports source and deposit selectors for participating member recoveries and merges with body edits', async () => {
    const memberAccounts: ExpenseAccountOptionDto[] = [
      ...accounts,
      { id: 'asset-m2', name: '민구 통장', ownerMemberId: 'member-2', kind: 'cash_account', subtype: 'bank_account', valuationMode: 'manual', status: 'active' }
    ];
    const memberAssetStates: AssetStates = {
      ...assetStates,
      'asset-m2': { id: 'asset-m2', balance: '200000', principal: null, quantity: null, quantityUnit: null, version: '3' }
    };
    const prevDraft = makeInstallmentDraft({
      paymentPlan: 'lump-sum',
      paymentStatus: '납부 대기',
      paymentAmount: 50000,
      splits: [{ id: 'split-1', categoryId: 'cat-1', amount: 50000, discount: 0, installmentFee: 0 }],
      recoveries: []
    });
    const savedDraft = makeInstallmentDraft({
      paymentPlan: 'lump-sum',
      paymentStatus: '납부 대기',
      paymentAmount: 60000,
      splits: [{ id: 'split-1', categoryId: 'cat-1', amount: 60000, discount: 0, installmentFee: 0 }],
      recoveries: [
        {
          id: 'rec-m2',
          counterpartyMemberId: 'member-2',
          counterpartyName: '민구',
          isCustomPerson: false,
          targetAmount: 30000,
          receivedAmount: 30000,
          depositAccountId: 'asset-fund'
        }
      ]
    });

    const plan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods: [cardMethod],
      accounts: memberAccounts,
      assetStates: memberAssetStates,
      isEdit: true,
      loadAdjustments: async () => []
    });

    const recoveryItem = plan?.items.find((item) => item.kind === 'recovery');
    expect(recoveryItem?.sourceAccountSelector?.options.map((opt) => opt.accountId)).toEqual(['asset-m2', '__unregistered__']);
    expect(recoveryItem?.accountSelector?.selectedAccountId).toBe('asset-fund');

    const resolved = plan!.resolveSelection({
      balanceIds: ['expense-body', recoveryItem!.id],
      adjustmentIds: [],
      accountOverrides: {
        [recoveryItem!.id]: 'asset-pay',
        [`${recoveryItem!.id}:source`]: 'asset-m2'
      }
    });

    expect(resolved.effectiveDraft.recoveries[0]?.depositAccountId).toBe('asset-pay');
    expect(resolved.balanceReflections).toEqual([
      { accountId: 'asset-fund', delta: -10000, accountVersion: '1' },
      { accountId: 'asset-pay', delta: 40000, accountVersion: '2' },
      { accountId: 'asset-m2', delta: -30000, accountVersion: '3' }
    ]);
  });
});

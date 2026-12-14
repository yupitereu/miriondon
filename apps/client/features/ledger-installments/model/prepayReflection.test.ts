import { describe, expect, it } from 'vitest';

import { buildPrepayReflectionPlan } from './prepayReflection';

import type { AssetStates } from '@/entities/asset';
import type { ExpenseAccountOptionDto, InstallmentPlanDto, InstallmentRoundDto } from '@/shared/types';

const accounts: ExpenseAccountOptionDto[] = [
  { id: 'acc-fund', name: '직장인 우대', ownerMemberId: 'm-1', kind: 'cash_account', subtype: 'bank_account', status: 'active', valuationMode: 'manual' },
  { id: 'acc-pay', name: 'KB 결제계좌', ownerMemberId: 'm-1', kind: 'cash_account', subtype: 'bank_account', status: 'active', valuationMode: 'manual' }
];

const assetStates: AssetStates = {
  'acc-fund': { id: 'acc-fund', balance: '3200000', quantity: null, quantityUnit: null, version: '5' },
  'acc-pay': { id: 'acc-pay', balance: '500000', quantity: null, quantityUnit: null, version: '3' }
};

const round: InstallmentRoundDto = {
  id: 'occ-2',
  version: '1',
  roundNumber: 2,
  totalMonths: 3,
  isPayoffRound: false,
  yearMonth: '2026.12',
  dateLabel: '12.14',
  dueDate: '2026-12-14',
  basePrincipal: '100000',
  amount: '100000',
  status: 'needs_preparation',
  hasRecovery: false,
  recoveryAmount: '0',
  occurrenceRecord: {
    id: 'occ-2',
    expenseId: 'exp-1',
    version: '1',
    expenseVersion: '1',
    transactionDate: '2026-11-14',
    budgetMonth: '2026-12',
    scheduledOn: '2026-12-14',
    merchant: '노트북',
    memo: null,
    approvedAmount: '300000',
    cardDiscount: '0',
    discountPerformanceRule: null,
    cardPoints: null,
    cardId: 'card-1',
    assetId: null,
    ownerMemberId: 'm-1',
    userMemberId: 'm-1',
    paymentAssetId: 'acc-pay',
    fundingAssetId: 'acc-fund',
    status: 'needs_preparation',
    sourceKind: 'manual',
    sourceRuleId: null,
    installmentNo: 2,
    installmentTotalCount: 3,
    installmentKind: 'interest_free',
    installmentInitialNo: 1,
    installmentPrincipal: '100000',
    installmentFee: '0',
    payableAmount: '100000',
    installmentFixedPrincipalSum: '100000',
    installmentRemainingEditableCount: 2,
    hasLockedSiblingRounds: false,
    performanceState: 'excluded',
    splits: [],
    recoveries: []
  }
};

const plan: InstallmentPlanDto = {
  id: 'inst-1',
  expenseId: 'exp-1',
  merchant: '노트북',
  memo: '',
  categoryName: '생활비',
  paymentMethod: 'Easy shopping',
  cardId: 'card-1',
  userMemberId: 'm-1',
  approvalDate: '2026-11-14',
  approvedAmount: '300000',
  cardDiscount: '0',
  installmentKind: 'interest_free',
  totalMonths: 3,
  includeInCardPerformance: true,
  status: 'active',
  isEarlyPaid: false,
  rounds: [round]
};

describe('buildPrepayReflectionPlan (S23-4)', () => {
  it('returns null for needs_preparation status', () => {
    const result = buildPrepayReflectionPlan({
      plan,
      selectedRounds: [round],
      payoffAmount: 200000,
      status: 'needs_preparation',
      accounts,
      assetStates
    });
    expect(result).toBeNull();
  });

  it('builds payment account deduction reflection for paid status', () => {
    const result = buildPrepayReflectionPlan({
      plan,
      selectedRounds: [round],
      payoffAmount: 200000,
      status: 'paid',
      accounts,
      assetStates
    });
    expect(result).not.toBeNull();
    expect(result!.resolveSelection(['prepay-body'], {})).toEqual([{ accountId: 'acc-pay', delta: '-200000', accountVersion: '3' }]);
    expect(result!.resolveSelection([], {})).toEqual([]);
  });

  it('builds transfer reflection from funding to payment account for pending status', () => {
    const result = buildPrepayReflectionPlan({
      plan,
      selectedRounds: [round],
      payoffAmount: 200000,
      status: 'pending',
      accounts,
      assetStates
    });
    expect(result).not.toBeNull();
    expect(result!.resolveSelection(['prepay-body'], {})).toEqual([
      { accountId: 'acc-fund', delta: '-200000', accountVersion: '5' },
      { accountId: 'acc-pay', delta: '200000', accountVersion: '3' }
    ]);
  });
});

import { prepayFunding, type ExpensePaymentStatusCode } from '@repo/domain';

import { getAssetBalance, type AssetStates } from '@/entities/asset';
import { formatWon } from '@/shared/lib';
import type { ExpenseAccountOptionDto, InstallmentPlanDto, InstallmentRoundDto } from '@/shared/types';
import type { BalanceReflectionItem } from '@/shared/ui';

export type PrepayBalanceReflection = {
  accountId: string;
  delta: string;
  accountVersion: string;
};

export type PrepayReflectionPlan = {
  items: BalanceReflectionItem[];
  description: string;
  confirmLabel: string;
  resolveSelection: (selectedIds: string[], selectedAccountOverrides: Record<string, string>) => PrepayBalanceReflection[];
};

export const prepayFundingPreview = (plan: InstallmentPlanDto, rounds: readonly InstallmentRoundDto[], amount: number, status: ExpensePaymentStatusCode) => {
  const first = rounds[0]!.occurrenceRecord;
  const pending = rounds.reduce(
    (sum, round) => (round.status === 'pending' && !round.isPayoffRound && round.occurrenceRecord.paymentAssetId === first.paymentAssetId ? sum + Number(round.amount) : sum),
    0
  );
  return prepayFunding(amount, pending, Number(plan.prepayCredit ?? 0), status, first.paymentAssetId === first.fundingAssetId);
};

/** 할부 선결제(납부 완료·납부 대기) 시 공통 BalanceReflectionDialog 항목과 선택 해석기를 생성한다. */
export const buildPrepayReflectionPlan = ({
  plan,
  selectedRounds,
  payoffAmount,
  status,
  accounts,
  assetStates
}: {
  plan: InstallmentPlanDto;
  selectedRounds: readonly InstallmentRoundDto[];
  payoffAmount: number;
  status: ExpensePaymentStatusCode;
  accounts: readonly ExpenseAccountOptionDto[];
  assetStates: AssetStates;
}): PrepayReflectionPlan | null => {
  if (status === 'needs_preparation' || payoffAmount <= 0 || selectedRounds.length === 0) return null;

  const firstSelected = selectedRounds[0]!;
  const paymentAssetId = firstSelected.occurrenceRecord.paymentAssetId;
  const fundingAssetId = firstSelected.occurrenceRecord.fundingAssetId;

  const canReflectAccount = (accountId: string) => {
    const account = accounts.find((item) => item.id === accountId);
    const state = assetStates[accountId];
    return Boolean(account && state && account.valuationMode === 'manual');
  };

  const { reserved, creditUsed, transfer } = prepayFundingPreview(plan, selectedRounds, payoffAmount, status);
  const covered = reserved + creditUsed;
  const title = `${plan.merchant} 선결제`;

  if (status === 'paid') {
    const reflectable = canReflectAccount(paymentAssetId);
    const paymentAccount = accounts.find((item) => item.id === paymentAssetId);
    const paymentBalance = getAssetBalance(assetStates[paymentAssetId]) ?? 0;
    const eligibleAccounts = accounts
      .filter((account) => account.status === 'active' && canReflectAccount(account.id))
      .map((account) => ({
        accountId: account.id,
        accountName: account.name,
        before: getAssetBalance(assetStates[account.id]) ?? 0
      }));

    const item: BalanceReflectionItem = {
      id: 'prepay-body',
      title,
      defaultChecked: reflectable,
      unselectedNotice: '선결제 내역만 저장하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.',
      detail: covered ? `결제 계좌에 확보한 금액 ${formatWon(covered)}` : undefined,
      amount: -payoffAmount,
      signedAmount: true,
      amountTone: 'auto',
      unavailableReason: reflectable ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
      previews: [
        {
          accountId: paymentAssetId,
          accountName: paymentAccount?.name ?? '결제 계좌',
          badge: '출금 계좌',
          before: paymentBalance,
          delta: -payoffAmount
        }
      ],
      ...(reflectable && eligibleAccounts.length > 0
        ? {
            accountSelector: {
              label: '출금 계좌',
              targetAccountId: paymentAssetId,
              options: eligibleAccounts,
              selectedAccountId: paymentAssetId
            }
          }
        : {})
    };

    return {
      items: [item],
      description: covered ? '실제 출금액만 한 번 차감해요. 다른 계좌를 선택하면 기존 확보금은 결제 계좌에 남아요.' : '선결제 납부 완료 시 결제 계좌 잔액에 바로 반영할지 선택해 주세요.',
      confirmLabel: '선결제',
      resolveSelection: (selectedIds, selectedAccountOverrides) => {
        if (!selectedIds.includes('prepay-body')) return [];
        const targetId = selectedAccountOverrides['prepay-body'] || paymentAssetId;
        const targetState = assetStates[targetId];
        if (!canReflectAccount(targetId) || !targetState) return [];
        return [{ accountId: targetId, delta: String(-payoffAmount), accountVersion: targetState.version }];
      }
    };
  }

  // status === 'pending' (납부 대기: 송금 계좌 -> 결제 계좌 자금 확보)
  const fallbackSourceId = accounts.find((account) => account.status === 'active' && canReflectAccount(account.id) && account.id !== paymentAssetId)?.id ?? null;
  const sourceAssetId = fundingAssetId ?? fallbackSourceId;
  const isSameAccount = !sourceAssetId || sourceAssetId === paymentAssetId;

  if (isSameAccount || transfer === 0) {
    const item: BalanceReflectionItem = {
      id: 'prepay-body',
      title,
      defaultChecked: false,
      amount: payoffAmount,
      amountTone: 'primary',
      staticNotice: covered === payoffAmount ? '이미 전액 확보되어 추가 이체 없이 선결제 내역만 저장해요.' : '송금 계좌와 결제 계좌가 같아 금액을 옮기지 않고 선결제 내역만 저장해요.'
    };
    return {
      items: [item],
      description: '선결제 납부 대기 처리 전 자산 현황 반영 여부를 확인해 주세요.',
      confirmLabel: '선결제',
      resolveSelection: () => []
    };
  }

  const allReflectable = canReflectAccount(sourceAssetId) && canReflectAccount(paymentAssetId);
  const sourceAccount = accounts.find((item) => item.id === sourceAssetId);
  const paymentAccount = accounts.find((item) => item.id === paymentAssetId);
  const eligibleSources = accounts
    .filter((account) => account.status === 'active' && canReflectAccount(account.id) && account.id !== paymentAssetId)
    .map((account) => ({
      accountId: account.id,
      accountName: account.name,
      before: getAssetBalance(assetStates[account.id]) ?? 0
    }));

  const item: BalanceReflectionItem = {
    id: 'prepay-body',
    title,
    defaultChecked: allReflectable,
    detail: covered ? `확보한 ${formatWon(covered)} 제외 · 추가 이체액` : undefined,
    unselectedNotice: '선결제 내역만 저장하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.',
    amount: transfer,
    signedAmount: false,
    amountTone: 'primary',
    unavailableReason: allReflectable ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
    previews: [
      {
        accountId: sourceAssetId,
        accountName: sourceAccount?.name ?? '송금 계좌',
        badge: '출금 계좌',
        before: getAssetBalance(assetStates[sourceAssetId]) ?? 0,
        delta: -transfer
      },
      {
        accountId: paymentAssetId,
        accountName: paymentAccount?.name ?? '결제 계좌',
        badge: '입금 계좌',
        before: getAssetBalance(assetStates[paymentAssetId]) ?? 0,
        delta: transfer
      }
    ],
    ...(allReflectable && eligibleSources.length > 0
      ? {
          accountSelector: {
            label: '송금 계좌',
            targetAccountId: sourceAssetId,
            options: eligibleSources,
            selectedAccountId: sourceAssetId
          }
        }
      : {})
  };

  return {
    items: [item],
    description: '선결제 납부 대기 처리 시 송금 계좌에서 결제 계좌로 자금 이동을 반영할지 선택해 주세요.',
    confirmLabel: '선결제',
    resolveSelection: (selectedIds, selectedAccountOverrides) => {
      if (!selectedIds.includes('prepay-body')) return [];
      const chosenSourceId = selectedAccountOverrides['prepay-body'] || sourceAssetId;
      const sourceState = assetStates[chosenSourceId];
      const paymentState = assetStates[paymentAssetId];
      if (chosenSourceId === paymentAssetId || !canReflectAccount(chosenSourceId) || !canReflectAccount(paymentAssetId) || !sourceState || !paymentState) return [];
      return [
        { accountId: chosenSourceId, delta: String(-transfer), accountVersion: sourceState.version },
        { accountId: paymentAssetId, delta: String(transfer), accountVersion: paymentState.version }
      ];
    }
  };
};

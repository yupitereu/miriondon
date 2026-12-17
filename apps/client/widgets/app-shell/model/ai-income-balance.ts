import { getAssetBalance, type AssetStates } from '@/entities/asset';
import { countReceivedMonths, type RecurringSubmission } from '@/features/ledger-budget';
import type { AiDraftItemDto, IncomeDepositAccountDto, LedgerSettingsResponseDto } from '@/shared/types';
import type { BalanceReflectionItem } from '@/shared/ui';

type IncomeRow = AiDraftItemDto & {
  previousAccountId?: string;
  previousReceivedAmount?: number;
  recurringReview?: RecurringSubmission;
};

export const incomeBalanceItems = (rows: IncomeRow[], states: AssetStates, accounts: IncomeDepositAccountDto[], settings?: LedgerSettingsResponseDto, months: readonly string[] = []) => {
  const items: BalanceReflectionItem[] = [];
  for (const row of rows) {
    if (row.kind !== 'income' || !row.assetId) continue;
    const rule = row.recurringReview;
    const count = rule?.applyToExistingMonths ? countReceivedMonths(months, rule.form) : 0;
    if (row.recurring && !count) continue;
    const previous = row.previousReceivedAmount ?? 0;
    const incoming = row.recurring ? (row.amount ?? 0) * count : row.status === 'received' ? (row.amount ?? 0) : 0;
    if (!incoming && !previous) continue;
    const beforeId = row.previousAccountId ?? row.assetId;
    const switching = previous > 0 && row.status === 'received' && beforeId !== row.assetId;
    const changes = switching
      ? [
          { id: beforeId, delta: -previous },
          { id: row.assetId, delta: incoming }
        ]
      : [{ id: row.status === 'pending' && !row.recurring ? beforeId : row.assetId, delta: incoming - previous }];
    if (!switching && !changes[0]?.delta) continue;
    const previews = changes.flatMap(({ id, delta }) => {
      const account = row.recurring
        ? settings?.assets.find((a) => a.id === id && !a.inactive && (settings.ledger.role === 'owner' || settings.ledger.role === 'admin' || a.ownerMemberId === settings.ledger.memberId))
        : accounts.find((a) => a.id === id);
      const before = getAssetBalance(states[id]);
      if (account?.subtype !== 'bank_account' || before === null || !Number.isSafeInteger(delta)) return [];
      return [{ accountId: id, accountName: account.name, before, delta }];
    });
    const available = previews.length === changes.length;
    items.push({
      id: row.id,
      title: row.title,
      detail: [row.recurring ? `고정 수입 · 입금 완료 ${count}개월` : row.date, switching ? '입금 계좌 변경' : (previews[0]?.accountName ?? row.paymentMethodName)].filter(Boolean).join(' · '),
      defaultChecked: available,
      amount: incoming - previous,
      signedAmount: true,
      amountTone: 'auto',
      previews: available ? previews : [],
      staticNotice: available ? undefined : '계좌 잔액을 반영할 수 없어 내역만 저장해요.'
    });
  }
  return items;
};

import type { PeriodMonthValue } from '@repo/ui-composition';

import { ledgerSettingsQueryOptions } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import type { ExpensesMonthlyResponseDto } from '@/shared/types';

/** 미생성 월은 활성 규칙의 적용 시작월과 이미 등록된 할부 회차로 미리 계산한다. */
export const getMonthCreationDescription = async (ledgerId: string, { year, month }: PeriodMonthValue) => {
  const target = `${year}-${String(month).padStart(2, '0')}`;
  const preview = await Promise.all([
    ledgerSettingsQueryOptions(ledgerId).queryFn(),
    apiClient.get<ExpensesMonthlyResponseDto>(`/ledgers/${ledgerId}/expenses`, { params: { year, month } })
  ])
    .then(([settings, { data }]) => {
      const rules = settings.recurringRules.filter((rule) => rule.status === 'active' && rule.startMonth <= target);
      const incomes = rules.filter((rule) => rule.kind === 'income').length;
      const expenses = rules.filter((rule) => rule.kind === 'expense').length;
      const installments = data.expenses.filter((item) => item.installmentNo !== null).length;
      return `적용 대상 고정 수입 ${incomes}건 · 고정 지출 ${expenses}건 · 등록된 할부 ${installments}건`;
    })
    .catch(() => '적용 대상 건수를 불러오지 못했어요.');
  return `${preview}\n이전 월은 다음 월의 분류와 예산을 복사하고, 미래 월은 현재 활성 분류와 기본 예산을 적용해요.`;
};

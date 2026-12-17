import { dialog, type PeriodMonthValue } from '@repo/ui-composition';
import type { QueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { ledgerMonthKeysQueryKey } from '@/entities/ledger';
import { invalidateExpenseRelatedQueries } from '@/features/ledger-expense';
import { ledgerIncomesQueryKey } from '@/features/ledger-income';
import { apiClient } from '@/shared/api';
import type { SettlementMonthPreviewDto, SettlementMonthSaveDto } from '@/shared/types';

export const fetchMonthPreview = async (ledgerId: string, { year, month }: PeriodMonthValue) =>
  (await apiClient.get<SettlementMonthPreviewDto>(`/ledgers/${ledgerId}/settlement/months/preview`, { params: { year, month }, errorNotice: 'handled' })).data;

export const describeMonthPreview = (data: SettlementMonthPreviewDto) => {
  const basis = data.previous ? '바로 다음 월의 분류와 월 예산만 복사해요.' : '가계부 설정의 활성 분류와 기본 예산을 적용해요.';
  return `새 고정 수입 ${data.incomeCount}건 · 새 고정 지출 ${data.expenseCount}건 · 등록된 할부 ${data.installmentCount}건\n${basis}`;
};

export const confirmMonthCreation = async (ledgerId: string, { year, month }: PeriodMonthValue) => {
  try {
    const data = await fetchMonthPreview(ledgerId, { year, month });
    const confirmed = await dialog.confirm({
      title: `${year}년 ${month}월 가계부를 만들까요?`,
      description: describeMonthPreview(data),
      confirmText: '만들기'
    });
    return confirmed ? data.previewToken : null;
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 401)
      await dialog.alert({
        title: '월 생성 정보를 확인하지 못했어요',
        description: axios.isAxiosError(error) ? (error.response?.data?.message ?? '잠시 후 다시 시도해 주세요.') : '잠시 후 다시 시도해 주세요.'
      });
    return null;
  }
};

export const createLedgerMonth = async ({ ledgerId, period, previewToken }: { ledgerId: string; period: PeriodMonthValue; previewToken: string }) =>
  (await apiClient.post<SettlementMonthSaveDto>(`/ledgers/${ledgerId}/settlement/months`, { year: period.year, month: period.month, previewToken })).data;

export const showMonthCreationError = (error: unknown) => {
  const response = axios.isAxiosError(error) ? error.response : null;
  if (response?.status === 401) return;
  void dialog.alert({ title: '월별 장부를 만들지 못했어요', description: response?.status === 409 ? (response.data?.message ?? '생성 대상을 다시 확인해 주세요.') : '잠시 후 다시 시도해 주세요.' });
};

export const refreshCreatedMonth = async (client: QueryClient, ledgerId: string) => {
  const keys = [ledgerIncomesQueryKey(ledgerId), ledgerMonthKeysQueryKey(ledgerId), ['ledger-settings', ledgerId]];
  await Promise.all([
    invalidateExpenseRelatedQueries(client, ledgerId),
    ...keys.map(async (queryKey) => {
      client.removeQueries({ queryKey, type: 'inactive' });
      await client.invalidateQueries({ queryKey });
    })
  ]);
};

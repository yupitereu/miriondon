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
  const basis = data.previous ? '바로 다음 월의 분류와 월 예산만 복사해요.' : '가계부 설정의 분류와 기본 예산을 적용해요.';
  return `${basis}\n고정 수입 ${data.incomeCount}건 · 고정 지출 ${data.expenseCount}건 · 등록된 할부 ${data.installmentCount}건`;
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

export type SettlementMonthDeletePreview = {
  manualExpenseCount: number;
  manualIncomeCount: number;
  recurringExpenseCount: number;
  recurringIncomeCount: number;
  installmentCount: number;
};

export const fetchMonthDeletePreview = async (ledgerId: string, { year, month }: PeriodMonthValue) =>
  (await apiClient.get<SettlementMonthDeletePreview>(`/ledgers/${ledgerId}/settlement/months/delete-preview`, { params: { year, month }, errorNotice: 'handled' })).data;

export const confirmMonthDeletion = async (ledgerId: string, { year, month }: PeriodMonthValue) => {
  try {
    const preview = await fetchMonthDeletePreview(ledgerId, { year, month });
    const manualParts: string[] = [];
    if (preview.manualExpenseCount > 0) manualParts.push(`지출 ${preview.manualExpenseCount}건`);
    if (preview.manualIncomeCount > 0) manualParts.push(`수입 ${preview.manualIncomeCount}건`);
    const recurringTotal = preview.recurringExpenseCount + preview.recurringIncomeCount;
    const hasManual = manualParts.length > 0;
    const summaryLines: string[] = [];
    if (hasManual) {
      summaryLines.push(`직접 등록한 ${manualParts.join(' · ')}이 함께 삭제돼요.`);
    }
    const cleanupTarget = recurringTotal > 0 ? `월별 예산과 자동 생성된 고정 거래 ${recurringTotal}건` : '월별 예산';
    const installmentNote = preview.installmentCount > 0 ? `등록된 할부 ${preview.installmentCount}건은 유지돼요.` : '할부 회차는 유지돼요.';
    summaryLines.push(`${cleanupTarget}이 정리되며, ${installmentNote}`);

    return await dialog.confirm({
      title: `${year}년 ${month}월 장부를 삭제할까요?`,
      description: summaryLines.join('\n'),
      confirmText: hasManual ? '그래도 삭제' : '삭제',
      variant: 'destructive'
    });
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 401)
      await dialog.alert({
        title: '월 삭제 정보를 확인하지 못했어요',
        description: axios.isAxiosError(error) ? (error.response?.data?.message ?? '잠시 후 다시 시도해 주세요.') : '잠시 후 다시 시도해 주세요.'
      });
    return false;
  }
};

export const deleteLedgerMonth = async ({ ledgerId, period }: { ledgerId: string; period: PeriodMonthValue }) =>
  (await apiClient.delete<{ ok: boolean }>(`/ledgers/${ledgerId}/settlement/months`, { params: { year: period.year, month: period.month } })).data;

export const showMonthDeletionError = (error: unknown) => {
  const response = axios.isAxiosError(error) ? error.response : null;
  if (response?.status === 401) return;
  void dialog.alert({ title: '월별 장부를 삭제하지 못했어요', description: response?.status === 409 ? (response.data?.message ?? '삭제 조건을 다시 확인해 주세요.') : '잠시 후 다시 시도해 주세요.' });
};

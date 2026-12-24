'use client';

import { getKstYearMonth } from '@repo/domain';
import { toast, type PeriodMonthValue } from '@repo/ui-composition';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { confirmMonthCreation, createLedgerMonth, refreshCreatedMonth, showMonthCreationError } from './month-preview';
import { canSelectLedgerMonth, getLedgerMonthCellStatus, resolveAccessibleLedgerPeriod } from './month-selection';

import { ledgerMonthKeysQueryOptions, useLedgerMonthKeys, useLedgerSelection } from '@/entities/ledger';

export const START_MONTH_CHANGED_NOTICE = {
  title: '장부 시작월이 바뀌었어요',
  description: '새 시작월의 이월금을 다시 확인해 주세요.'
};

const toMonthKey = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

const parseMonthSearchParam = (search: string): PeriodMonthValue | null => {
  const value = new URLSearchParams(search).get('month');
  const match = value ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(value) : null;
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
};

type UseLedgerMonthPeriodOptions = {
  ledgerId: string;
  initialPeriod?: PeriodMonthValue;
  confirmBeforeChange?: (next: PeriodMonthValue) => Promise<boolean> | boolean;
};

/**
 * 월 단위 가계부 화면들이 공유하는 조회 월 상태, URL(`?month=YYYY-MM`) · 세션 동기화,
 * 미생성 월 접근 폴백 및 인접 월 장부 생성 절차를 단일 컨트롤러로 조율한다.
 */
export const useLedgerMonthPeriod = ({ ledgerId, initialPeriod, confirmBeforeChange }: UseLedgerMonthPeriodOptions) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const selectPeriod = useLedgerSelection((state) => state.selectPeriod);
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => initialPeriod ?? useLedgerSelection.getState().selectedPeriod ?? getKstYearMonth());

  const activeLedgerIdRef = useRef(ledgerId);
  activeLedgerIdRef.current = ledgerId;
  const prevInitialKeyRef = useRef<string | null>(initialPeriod ? toMonthKey(initialPeriod) : null);

  const ledgerMonthKeysQuery = useLedgerMonthKeys(ledgerId);
  const createdMonthKeys = useMemo(() => new Set(ledgerMonthKeysQuery.data?.createdMonthKeys ?? []), [ledgerMonthKeysQuery.data?.createdMonthKeys]);

  const updateUrlMonth = useCallback(
    (period: PeriodMonthValue, mode: 'push' | 'replace') => {
      const params = new URLSearchParams(window.location.search);
      params.set('month', toMonthKey(period));
      params.delete('year');
      const href = `${window.location.pathname}?${params.toString()}`;

      if (mode === 'replace' && typeof router.replace === 'function') {
        router.replace(href, { scroll: false });
        return;
      }
      router.push(href, { scroll: false });
    },
    [router]
  );

  const createMonthMutation = useMutation({
    mutationFn: createLedgerMonth,
    onSuccess: async ({ firstMonthChanged }, { ledgerId: targetLedgerId, period }) => {
      await refreshCreatedMonth(queryClient, targetLedgerId);

      try {
        const refreshedMonths = await queryClient.fetchQuery({ ...ledgerMonthKeysQueryOptions(targetLedgerId), staleTime: 0 });
        if (!refreshedMonths.createdMonthKeys.includes(toMonthKey(period))) {
          toast({ title: '새 장부를 확인하지 못했어요', description: '월 목록을 새로고침한 뒤 다시 시도해 주세요.' });
          return;
        }
      } catch {
        toast({ title: '장부는 생성했지만 월 목록을 새로고침하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
        return;
      }

      if (activeLedgerIdRef.current === targetLedgerId) {
        setPeriodMonth(period);
        updateUrlMonth(period, 'push');
      }
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
    },
    onError: showMonthCreationError
  });

  const getMonthCellStatus = useCallback((target: { year: number; month?: number }) => getLedgerMonthCellStatus(target, createdMonthKeys), [createdMonthKeys]);

  const replacePeriodMonth = useCallback(
    (next: PeriodMonthValue) => {
      setPeriodMonth(next);
      updateUrlMonth(next, 'replace');
    },
    [updateUrlMonth]
  );

  const handlePeriodChange = async (next: PeriodMonthValue) => {
    if (!ledgerId || !ledgerMonthKeysQuery.data || createMonthMutation.isPending) return;
    const isCreated = createdMonthKeys.has(toMonthKey(next));
    if (isCreated && next.year === periodMonth.year && next.month === periodMonth.month) return;
    if (confirmBeforeChange && !(await confirmBeforeChange(next))) return;

    if (isCreated) {
      setPeriodMonth(next);
      updateUrlMonth(next, 'push');
      return;
    }

    if (!canSelectLedgerMonth(next, createdMonthKeys)) return;
    const previewToken = await confirmMonthCreation(ledgerId, next);
    if (!previewToken || activeLedgerIdRef.current !== ledgerId) return;
    createMonthMutation.mutate({ ledgerId, period: next, previewToken });
  };

  useEffect(() => {
    const nextInitialKey = initialPeriod ? toMonthKey(initialPeriod) : null;
    if (prevInitialKeyRef.current === nextInitialKey) return;
    prevInitialKeyRef.current = nextInitialKey;

    if (initialPeriod) {
      setPeriodMonth((prev) => (prev.year === initialPeriod.year && prev.month === initialPeriod.month ? prev : initialPeriod));
    }
  }, [initialPeriod]);

  useEffect(() => {
    selectPeriod(periodMonth);
  }, [ledgerId, periodMonth, selectPeriod]);

  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseMonthSearchParam(window.location.search);
      setPeriodMonth(parsed ?? getKstYearMonth());
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const keys = ledgerMonthKeysQuery.data?.createdMonthKeys;
    if (!keys?.length || ledgerMonthKeysQuery.isFetching || createMonthMutation.isPending) return;

    const fallback = resolveAccessibleLedgerPeriod(periodMonth, new Set(keys));
    if (!fallback) return;

    toast({
      title: `${periodMonth.year}년 ${periodMonth.month}월 장부가 아직 생성되지 않았어요`,
      description: `${fallback.year}년 ${fallback.month}월로 이동했어요.`
    });
    setPeriodMonth(fallback);
    updateUrlMonth(fallback, 'replace');
  }, [createMonthMutation.isPending, ledgerMonthKeysQuery.data?.createdMonthKeys, ledgerMonthKeysQuery.isFetching, periodMonth, updateUrlMonth]);

  return {
    periodMonth,
    setPeriodMonth,
    replacePeriodMonth,
    handlePeriodChange,
    createdMonthKeys,
    getMonthCellStatus,
    ledgerMonthKeysQuery,
    isCreatingMonth: createMonthMutation.isPending,
    isPeriodPickerDisabled: !ledgerId || ledgerMonthKeysQuery.isPending || createMonthMutation.isPending
  };
};

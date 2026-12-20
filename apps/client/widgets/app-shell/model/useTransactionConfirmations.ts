import { dialog, toast } from '@repo/ui-composition';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { invalidateExpenseRelatedQueries } from '@/features/ledger-expense';
import { apiClient } from '@/shared/api';
import type { ConfirmTransactionsRequest, FundConfirmationsDto } from '@/shared/types';

const DISMISSED_STORAGE_KEY = 'miriondon:tx-confirm-dismiss';
const sessionDismissedLedgers = new Set<string>();

/** 테스트 간 탭 세션 보류 상태를 초기화한다. */
export const resetTransactionConfirmationsSessionForTest = () => {
  sessionDismissedLedgers.clear();
};

const getTodayDateKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const readTodayDismissedMap = (today: string): Record<string, string> => {
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const active: Record<string, string> = {};
    for (const [id, date] of Object.entries(parsed)) {
      if (date === today) active[id] = date;
    }
    return active;
  } catch {
    return {};
  }
};

const isDismissedToday = (ledgerId: string): boolean => {
  const today = getTodayDateKey();
  return readTodayDismissedMap(today)[ledgerId] === today;
};

const writeDismissedToday = (ledgerId: string) => {
  try {
    const today = getTodayDateKey();
    const next = { ...readTodayDismissedMap(today), [ledgerId]: today };
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* 저장소 접근이 제한된 환경에서는 현재 탭 메모리 보류만 유지합니다. */
  }
};

/** 가계부별로 오늘 하루 알림 보류를 관리하고, 확인 화면에서는 열 때 본 내역과 잔액을 유지한다. */
export function useTransactionConfirmations(ledgerId?: string, options?: { autoOpen?: boolean }) {
  const autoOpen = options?.autoOpen ?? true;
  const client = useQueryClient();
  const [snapshot, setSnapshot] = useState<{ ledgerId: string; data: FundConfirmationsDto; partial?: boolean; auto?: boolean }>();
  const path = `/ledgers/${ledgerId}/funds/confirmations`;
  const queryKey = ['ledgers', ledgerId, 'funds', 'confirmations'];
  const query = useQuery({ queryKey, enabled: !!ledgerId, queryFn: async () => (await apiClient.get<FundConfirmationsDto>(path)).data, staleTime: 30000 });
  const count = query.data?.items?.length ?? 0;
  const data = snapshot?.ledgerId === ledgerId ? snapshot?.data : undefined;

  const open = () => {
    if (!ledgerId || !query.data) return;
    sessionDismissedLedgers.add(ledgerId);
    setSnapshot({ ledgerId, data: query.data });
  };

  const close = () => {
    if (ledgerId) sessionDismissedLedgers.add(ledgerId);
    setSnapshot(undefined);
  };

  const dismissForToday = () => {
    if (ledgerId) {
      sessionDismissedLedgers.add(ledgerId);
      writeDismissedToday(ledgerId);
    }
    setSnapshot(undefined);
  };

  useEffect(() => {
    if (!autoOpen || !ledgerId || !count || data || !query.data || query.isFetching) return;
    if (sessionDismissedLedgers.has(ledgerId) || isDismissedToday(ledgerId)) return;

    const current = query.data;
    let active = true;
    let timer: number;
    const prompt = () => {
      if (!active || sessionDismissedLedgers.has(ledgerId) || isDismissedToday(ledgerId)) return;
      if (document.hidden || document.querySelector('[role="dialog"],[role="alertdialog"],input:focus,textarea:focus,select:focus,[contenteditable="true"]:focus')) {
        timer = window.setTimeout(prompt, 750);
        return;
      }
      sessionDismissedLedgers.add(ledgerId);
      setSnapshot({ ledgerId, data: current, auto: true });
    };
    timer = window.setTimeout(prompt, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [autoOpen, ledgerId, count, data, query.data, query.isFetching]);

  const save = useMutation({
    mutationFn: async (request: ConfirmTransactionsRequest) => {
      await apiClient.put(path, request);
    },
    onSuccess: async (_, request) => {
      if (!ledgerId) return;
      const tokens = new Set(request.tokens);
      const remaining = data?.items.some((item) => !tokens.has(item.token));
      client.setQueryData<FundConfirmationsDto>(queryKey, (old) => old && { ...old, items: old.items.filter((item) => !tokens.has(item.token)) });
      await Promise.all([invalidateExpenseRelatedQueries(client, ledgerId), client.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'incomes'] })]);
      const fresh = client.getQueryData<FundConfirmationsDto>(queryKey);
      setSnapshot(remaining && fresh?.items.length && !client.getQueryState(queryKey)?.error ? { ledgerId, data: fresh, partial: true } : undefined);
      toast({ title: `${tokens.size}건을 완료 처리했어요` });
    },
    onError: async () => {
      setSnapshot(undefined);
      await client.invalidateQueries({ queryKey });
      void dialog.alert({ title: '입출금을 완료하지 못했어요', description: '거래 내역과 계좌 잔액을 다시 확인해 주세요.' });
    }
  });

  return {
    count,
    open,
    data,
    isAutoOpened: Boolean(snapshot?.ledgerId === ledgerId && snapshot?.auto),
    selectAll: !snapshot?.partial,
    close,
    dismissForToday,
    save: save.mutate,
    pending: save.isPending
  };
}

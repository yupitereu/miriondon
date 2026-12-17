import { dialog, toast } from '@repo/ui-composition';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { invalidateExpenseRelatedQueries } from '@/features/ledger-expense';
import { apiClient } from '@/shared/api';
import type { FundConfirmationsDto, ConfirmTransactionsRequest } from '@/shared/types';

/** 가계부별로 알림을 보류하고 확인 화면에서는 열 때 본 내역과 잔액을 유지한다. */
export function useTransactionConfirmations(ledgerId?: string) {
  const client = useQueryClient();
  const [snapshot, setSnapshot] = useState<{ ledgerId: string; data: FundConfirmationsDto; partial?: boolean }>();
  const path = `/ledgers/${ledgerId}/funds/confirmations`;
  const queryKey = ['ledgers', ledgerId, 'funds', 'confirmations'];
  const query = useQuery({ queryKey, enabled: !!ledgerId, queryFn: async () => (await apiClient.get<FundConfirmationsDto>(path)).data, staleTime: 30000 });
  const count = query.data?.items?.length ?? 0;
  const data = snapshot?.ledgerId === ledgerId ? snapshot?.data : undefined;
  const reminderKey = 'confirmations:' + ledgerId;
  const open = () => {
    if (!ledgerId || !query.data) return;
    sessionStorage.setItem(reminderKey, String(Date.now() + 1800000));
    setSnapshot({ ledgerId, data: query.data });
  };
  useEffect(() => {
    if (!ledgerId || !count || data || !query.data || query.isFetching) return;
    const current = query.data;
    let active = true;
    let timer: number;
    const prompt = async () => {
      if (Number(sessionStorage.getItem(reminderKey)) > Date.now()) return;
      if (document.hidden || document.querySelector('[role="dialog"],[role="alertdialog"],input:focus,textarea:focus,select:focus,[contenteditable="true"]:focus')) {
        timer = window.setTimeout(prompt, 750);
        return;
      }
      sessionStorage.setItem(reminderKey, String(Date.now() + 1800000));
      const accepted = await dialog.confirm({
        title: '확인할 거래가 있어요',
        description: `입출금 예정일이 지난 거래 ${count}건을 확인해 주세요.`,
        cancelText: '나중에',
        confirmText: '확인하기'
      });
      if (active && accepted) setSnapshot({ ledgerId, data: current });
    };
    timer = window.setTimeout(prompt, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [ledgerId, count, data, query.data, query.isFetching, reminderKey]);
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
  return { count, open, data, selectAll: !snapshot?.partial, close: () => setSnapshot(undefined), save: save.mutate, pending: save.isPending };
}

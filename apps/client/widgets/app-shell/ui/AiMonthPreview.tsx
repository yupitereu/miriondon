import { toast } from '@repo/ui-composition';
import { Button } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { START_MONTH_CHANGED_NOTICE, createLedgerMonth, describeMonthPreview, fetchMonthPreview, refreshCreatedMonth, showMonthCreationError } from '@/features/settlement-budget';

/** AI는 연월만 제안하고, 사용자가 서버에서 조회한 생성 계획을 확인한 뒤 저장한다. */
export const AiMonthPreview = ({ ledgerId, monthKey, onCreated }: { ledgerId: string; monthKey: string; onCreated: (content: string) => void }) => {
  const client = useQueryClient();
  const period = { year: Number(monthKey.slice(0, 4)), month: Number(monthKey.slice(5)) };
  const title = `${period.year}년 ${period.month}월 장부`;
  const preview = useQuery({
    queryKey: ['ledgers', ledgerId, 'month-preview', monthKey],
    queryFn: () => fetchMonthPreview(ledgerId, period),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false
  });
  const create = useMutation({
    mutationFn: createLedgerMonth,
    onSuccess: async ({ firstMonthChanged }) => {
      onCreated(`${title} 생성 완료`);
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
      await refreshCreatedMonth(client, ledgerId);
    },
    onError: (error) => {
      showMonthCreationError(error);
      void preview.refetch();
    }
  });

  if (preview.isPending) return <p role="status">장부 생성 정보를 불러오고 있어요.</p>;
  if (preview.isError) {
    const response = axios.isAxiosError(preview.error) ? preview.error.response : null;
    return (
      <div className="space-y-2 text-sm">
        <p role="status">{response?.data?.message ?? '장부 생성 정보를 확인하지 못했어요.'}</p>
        {response?.status !== 403 && response?.status !== 409 ? (
          <Button type="button" variant="outline" size="sm" disabled={preview.isFetching} onClick={() => void preview.refetch()}>
            다시 시도
          </Button>
        ) : null}
      </div>
    );
  }

  const { previewToken } = preview.data;
  return (
    <div className="w-full space-y-2 rounded-xl border border-border bg-brand-secondary/5 p-3 text-xs">
      <p className="text-sm font-bold">{title} 미리보기</p>
      <p className="whitespace-pre-line text-muted-foreground tabular-nums">{describeMonthPreview(preview.data)}</p>
      <Button type="button" variant="soft" size="sm" className="w-full" disabled={create.isPending || preview.isFetching} onClick={() => create.mutate({ ledgerId, period, previewToken })}>
        {create.isPending ? '생성 중' : '장부 생성'}
      </Button>
    </div>
  );
};

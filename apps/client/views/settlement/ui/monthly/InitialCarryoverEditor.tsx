'use client';

import { MAX_INITIAL_CARRYOVER_AMOUNT } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  toast,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Button, NumberInput } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useSearchParams } from 'next/navigation';
import { createContext, useContext, useId, useState, type FormEvent, type ReactNode } from 'react';

import { apiClient } from '@/shared/api';
import { useAssistantReview, formatWon } from '@/shared/lib';
import type { SettlementInitialCarryoverDto, UpdateInitialCarryoversRequestDto } from '@/shared/types';
import { useUnsavedChanges, useDeferredOverlayClose } from '@/shared/ui';

type DraftCategory = SettlementInitialCarryoverDto['categories'][number] & { previousAmount: number | null };

type EditorProps = { ledgerId: string; period: PeriodMonthValue; initialCarryover: SettlementInitialCarryoverDto };
type Session = EditorProps & { rows: DraftCategory[]; reportSaved?: (amounts: Map<string, number>) => void };
const OpenEditor = createContext<((session: Session) => void) | null>(null);

// 월 쿼리 변경으로 페이지가 재마운트돼도 검토 중인 금액과 저장 콜백은 월별 결산 안에서 유지한다.
export const MonthlyCarryoverProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  return (
    <OpenEditor value={setSession}>
      {children}
      {session && <CarryoverDialog key={session.initialCarryover.monthId} {...session} close={() => setSession(null)} />}
    </OpenEditor>
  );
};

export const InitialCarryoverEditor = (props: EditorProps) => {
  const { ledgerId, period, initialCarryover } = props;
  const open = useContext(OpenEditor);
  const month = useSearchParams().get('month');
  const isTargetMonth = month === `${period.year}-${String(period.month).padStart(2, '0')}`;
  useAssistantReview(open && isTargetMonth ? ledgerId : undefined, ['carryover'], (action) => {
    const proposals = action.carryovers ?? [action];
    const amounts = new Map(proposals.map((row) => [row.targetId, Number(row.after)]));
    if (proposals.some((row) => !initialCarryover.categories.some((c) => c.id === row.targetId) || row.after == null || !Number.isSafeInteger(Number(row.after)))) {
      toast.destructive({ title: '분류가 변경됐어요. 시작 이월금을 다시 요청해 주세요.' });
      return;
    }
    const next = initialCarryover.categories.map((item) => ({ ...item, previousAmount: item.amount, amount: amounts.get(item.id) ?? item.amount }));
    if (action.onCarryoversSaved && next.every((row) => row.amount === row.previousAmount)) {
      action.onCarryoversSaved(new Map(next.flatMap((row) => (row.amount === null ? [] : [[row.id, row.amount] as const]))));
      toast({ title: '이미 저장된 시작 이월금과 같아요' });
      return;
    }
    open?.({ ...props, rows: next, reportSaved: action.onCarryoversSaved });
  });
  const hasSavedAmounts = initialCarryover.categories.some(({ amount }) => amount !== null);
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => open?.({ ...props, rows: initialCarryover.categories.map((item) => ({ ...item, previousAmount: item.amount })) })}>
      {hasSavedAmounts ? '시작 이월금 수정' : '시작 이월금 입력'}
    </Button>
  );
};

const CarryoverDialog = ({ ledgerId, period, initialCarryover, rows, reportSaved, close }: Session & { close: () => void }) => {
  const formId = useId();
  const queryClient = useQueryClient();
  const { open: overlayOpen, requestClose } = useDeferredOverlayClose(close);
  const [draft, setDraft] = useState(rows);
  const [error, setError] = useState('');
  const changes = draft.filter(({ amount, previousAmount }) => amount !== previousAmount);
  const total = draft.reduce((sum, { amount }) => sum + (amount ?? 0), 0);
  useUnsavedChanges(changes.length > 0);

  const invalidateSettlement = () => queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] });
  const save = useMutation({
    mutationFn: (input: UpdateInitialCarryoversRequestDto) => apiClient.patch(`/ledgers/${ledgerId}/settlement/monthly/initial-carryovers`, input),
    onSuccess: async () => {
      reportSaved?.(new Map(draft.flatMap((row) => (row.amount === null ? [] : [[row.id, row.amount] as const]))));
      close();
      toast({ title: '시작 이월금을 저장했어요' });
      await Promise.all([invalidateSettlement(), queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] })]);
    },
    onError: async (reason) => {
      const status = axios.isAxiosError(reason) ? reason.response?.status : undefined;
      if (status === 401) return;
      if (status === 409 && axios.isAxiosError(reason)) {
        const message = reason.response?.data?.message;
        close();
        toast.destructive({ title: typeof message === 'string' ? message : '최신 시작 이월금을 확인해 주세요.' });
        await invalidateSettlement();
        return;
      }
      setError('시작 이월금을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending || changes.length === 0) return;
    if (changes.some(({ amount }) => amount === null)) {
      setError('기존 이월금을 없애려면 0원을 입력해 주세요.');
      return;
    }
    if (changes.some(({ amount }) => !Number.isSafeInteger(amount) || Math.abs(amount ?? 0) > MAX_INITIAL_CARRYOVER_AMOUNT)) {
      setError(`이월금은 ±${formatWon(MAX_INITIAL_CARRYOVER_AMOUNT)} 이내의 정수로 입력해 주세요.`);
      return;
    }
    save.mutate({ monthId: initialCarryover.monthId, carryovers: changes.map(({ id, amount, previousAmount }) => ({ categoryId: id, amount: amount ?? 0, previousAmount })) });
  };

  return (
    <ResponsiveOverlay open={overlayOpen} onOpenChange={(next) => !next && !save.isPending && requestClose()}>
      <ResponsiveOverlayContent size="md" preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>시작 이월금</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>
            {period.year}년 {period.month}월 1일 기준으로 분류별로 남아 있던 금액을 입력해 주세요.
          </ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody>
          <form id={formId} className="space-y-3" onSubmit={submit}>
            {draft.map(({ id, name, amount }) => (
              <div key={id} className="flex items-center justify-between gap-3">
                <label htmlFor={`${formId}-${id}`} className="min-w-0 text-sm font-semibold">
                  {name}
                </label>
                <NumberInput
                  id={`${formId}-${id}`}
                  value={amount}
                  allowNegative
                  suffix="원"
                  placeholder="미입력"
                  wrapperClassName="w-36 shrink-0"
                  disabled={save.isPending}
                  onValueChange={(value) => {
                    setDraft((items) => items.map((item) => (item.id === id ? { ...item, amount: value } : item)));
                    setError('');
                  }}
                />
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-sm font-semibold">
              <span>합계</span>
              <output className="tabular-nums">{formatWon(total)}</output>
            </div>
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </form>
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          <Button type="button" variant="outline" onClick={close} disabled={save.isPending}>
            취소
          </Button>
          <Button type="submit" form={formId} disabled={save.isPending || changes.length === 0}>
            {save.isPending ? '저장 중…' : '저장'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

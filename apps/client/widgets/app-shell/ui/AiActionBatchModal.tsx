'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  toast
} from '@repo/ui-composition';
import { Badge, Button, Checkbox } from '@repo/ui-core';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import { actionSummary } from '../model/ai-action-summary';

import type { ReviewItem } from './AiActionReview';

import { apiClient } from '@/shared/api';
import type { AiActionApplyResponseDto, AiActionDto } from '@/shared/types';

export const BATCH_APPLICABLE_ACTION_KINDS: ReadonlySet<AiActionDto['kind']> = new Set([
  'categoryCreate',
  'categoryEdit',
  'categoryDelete',
  'categoryRestore',
  'defaultBudget',
  'monthlyBudget',
  'ruleEdit',
  'ruleDelete',
  'expenseDelete',
  'incomeDelete',
  'assetBalance',
  'assetCreate',
  'assetEdit',
  'assetDelete',
  'cardDelete',
  'fundStatus',
  'receive',
  'outsiderCreate',
  'outsiderEdit',
  'outsiderDelete'
]);

export const isBatchApplicableAction = (kind: AiActionDto['kind']) => BATCH_APPLICABLE_ACTION_KINDS.has(kind);

export type BatchCandidate = {
  index: number;
  item: ReviewItem;
};

const toActionPayload = (item: ReviewItem): AiActionDto => ({
  kind: item.kind,
  targetId: item.targetId,
  month: item.month,
  value: item.value,
  mode: item.mode,
  unit: item.unit,
  ...(item.field !== undefined ? { field: item.field } : {}),
  ...(item.paymentDate !== undefined ? { paymentDate: item.paymentDate } : {}),
  ...(item.categoryType !== undefined ? { categoryType: item.categoryType } : {}),
  ...(item.defaultBudget !== undefined ? { defaultBudget: item.defaultBudget } : {}),
  ...(item.inviteEmail !== undefined ? { inviteEmail: item.inviteEmail } : {}),
  ...(item.assetDraft !== undefined ? { assetDraft: item.assetDraft } : {})
});

export const AiActionBatchModal = ({
  open,
  ledgerId,
  candidates,
  onClose,
  onApplied
}: {
  open: boolean;
  ledgerId: string;
  candidates: readonly BatchCandidate[];
  onClose: () => void;
  onApplied: (updates: ReadonlyMap<number, Partial<ReviewItem>>) => void;
}) => {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<number>>(() => new Set(candidates.map((c) => c.index)));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const toggleIndex = (index: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  };

  const allSelected = candidates.length > 0 && selected.size === candidates.length;

  const handleApply = async () => {
    if (pending || selected.size === 0) return;
    const chosen = candidates.filter((c) => selected.has(c.index));
    if (!chosen.length) return;

    setPending(true);
    setError('');
    try {
      const { data } = await apiClient.post<AiActionApplyResponseDto>(
        `/ledgers/${ledgerId}/ai/actions/apply`,
        { actions: chosen.map((c) => toActionPayload(c.item)) },
        { errorNotice: 'handled' }
      );
      const updates = new Map<number, Partial<ReviewItem>>();
      for (const result of data.results) {
        const target = chosen[result.index];
        if (!target) continue;
        if (result.ok) {
          updates.set(target.index, { outcome: 'saved', reason: undefined });
        } else {
          updates.set(target.index, { reason: result.message ?? '작업을 적용하지 못했어요.' });
        }
      }
      onApplied(updates);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }),
        queryClient.invalidateQueries({ queryKey: ['ledger-member-profiles', ledgerId] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'incomes'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'funds'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'assets'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'receivables'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'installments'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'months'] })
      ]);
      if (data.failedCount === 0) {
        toast({ title: `${data.appliedCount}건을 한 번에 적용했어요` });
      } else if (data.appliedCount > 0) {
        toast({ title: `${data.appliedCount}건 적용, ${data.failedCount}건은 적용하지 못했어요` });
      } else {
        toast({ title: '선택한 작업을 적용하지 못했어요' });
      }
      onClose();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 401) return;
      const message = axios.isAxiosError(err) ? err.response?.data?.message : null;
      setError(typeof message === 'string' ? message : '작업을 일괄 적용하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setPending(false);
    }
  };

  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <ResponsiveOverlayContent size="lg">
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>변경 작업 일괄 검토</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>적용할 항목을 확인한 뒤 한 번에 반영할 수 있어요.</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody className="flex flex-col gap-3">
          <div className="flex shrink-0 items-center justify-between gap-3">
            <Checkbox
              label="전체 선택"
              checked={allSelected}
              disabled={pending}
              onCheckedChange={(checked) => setSelected(new Set(checked === true ? candidates.map((c) => c.index) : []))}
            />
            <span className="text-xs font-medium text-muted-foreground tabular-nums">{selected.size}건 선택</span>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {candidates.map(({ index, item }) => {
              const { operation, title, detail, amount, changes } = actionSummary(item);
              const removal = item.kind.endsWith('Delete');
              return (
                <li key={index} className="flex items-start gap-2 px-3 py-2.5">
                  <Checkbox
                    aria-label={`${operation} ${title || ''}`.trim() + ' 선택'}
                    checked={selected.has(index)}
                    disabled={pending}
                    onCheckedChange={() => toggleIndex(index)}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1 space-y-1 text-sm [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={removal ? 'destructive' : 'wine'} size="sm">
                        {operation}
                      </Badge>
                      {item.month ? <span className="text-xs text-muted-foreground">{item.month}</span> : null}
                      {amount ? <span className="ml-auto text-xs font-bold tabular-nums">{amount}</span> : null}
                    </div>
                    {title ? <p className="font-semibold text-foreground">{title}</p> : null}
                    {detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
                    {changes?.length ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                        {changes.map((c) => (
                          <span key={c.field}>
                            {c.field}: {c.from} → <strong className="font-semibold text-primary">{c.to}</strong>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          <div className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto">
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              취소
            </Button>
            <Button type="button" disabled={pending || selected.size === 0} onClick={() => void handleApply()}>
              {pending ? (
                <>
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  적용 중…
                </>
              ) : (
                `선택한 ${selected.size}건 적용`
              )}
            </Button>
          </div>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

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
  toast
} from '@repo/ui-composition';
import { Button, NumberInput } from '@repo/ui-core';
import { useId, useState } from 'react';

import { ANNUAL_CATEGORIES, FIRST_DEMO_LEDGER_MONTH, type AnnualCategory } from '@/previews/settlement/annual-settlement-data';
import { formatWon } from '@/shared/design-format';

export type InitialCarryovers = Partial<Record<AnnualCategory, number | null>>;

export const InitialCarryoverEditor = ({ amounts, onSave }: { amounts: InitialCarryovers; onSave: (next: InitialCarryovers) => void }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<InitialCarryovers>({});
  const formId = useId();
  const changes = ANNUAL_CATEGORIES.filter(({ id }) => (draft[id] ?? null) !== (amounts[id] ?? null));
  const total = ANNUAL_CATEGORIES.reduce((sum, { id }) => sum + (draft[id] ?? 0), 0);
  const invalid = changes.some(({ id }) => draft[id] == null || !Number.isSafeInteger(draft[id]) || Math.abs(draft[id] ?? 0) > MAX_INITIAL_CARRYOVER_AMOUNT);
  const hasSavedAmounts = Object.values(amounts).some((amount) => amount != null);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setDraft(amounts);
          setOpen(true);
        }}
      >
        {hasSavedAmounts ? '시작 이월금 수정' : '시작 이월금 입력'}
      </Button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen}>
        <ResponsiveOverlayContent size="md" preventOutsideDismiss>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>시작 이월금</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>
              {FIRST_DEMO_LEDGER_MONTH.year}년 {FIRST_DEMO_LEDGER_MONTH.month}월 1일 기준으로 분류별로 남아 있던 금액을 입력해 주세요.
            </ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <form
              id={formId}
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (invalid || changes.length === 0) return;
                onSave(draft);
                setOpen(false);
                toast({ title: '시작 이월금을 저장했어요' });
              }}
            >
              {ANNUAL_CATEGORIES.map(({ id, name }) => (
                <div key={id} className="flex items-center justify-between gap-3">
                  <label htmlFor={`${formId}-${id}`} className="min-w-0 text-sm font-semibold">
                    {name}
                  </label>
                  <NumberInput
                    id={`${formId}-${id}`}
                    value={draft[id] ?? null}
                    allowNegative
                    suffix="원"
                    placeholder="미입력"
                    wrapperClassName="w-36 shrink-0"
                    onValueChange={(amount) => setDraft((current) => ({ ...current, [id]: amount }))}
                  />
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-sm font-semibold">
                <span>합계</span>
                <output className="tabular-nums">{formatWon(total)}</output>
              </div>
              {invalid ? <p className="text-xs text-destructive">금액을 확인해 주세요. 기존 이월금을 없애려면 0원을 입력해 주세요.</p> : null}
            </form>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              취소
            </Button>
            <Button type="submit" form={formId} disabled={invalid || changes.length === 0}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </>
  );
};

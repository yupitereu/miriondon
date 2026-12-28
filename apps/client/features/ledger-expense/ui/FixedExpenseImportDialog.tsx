'use client';

import { Button, Checkbox, cn } from '@repo/ui-core';

import { MemberAvatar } from '@/entities/ledger';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type FixedExpenseRule = LedgerSettingsResponseDto['recurringRules'][number];

/** 등록 가능한 고정 지출 규칙 목록을 선택해 이번 달 지출 내역으로 일괄 추가할 수 있게 표시한다. */
export const FixedExpenseImportSection = ({
  ledgerId,
  rules,
  appliedRuleIds,
  selectedIds,
  showMember = true,
  onSelectedIdsChange
}: {
  ledgerId: string;
  rules: readonly FixedExpenseRule[];
  appliedRuleIds: readonly string[];
  selectedIds: ReadonlySet<string>;
  showMember?: boolean;
  onSelectedIdsChange: (next: Set<string>) => void;
}) => {
  const appliedSet = new Set(appliedRuleIds);
  const eligibleRules = rules.filter((rule) => rule.status === 'active' && (rule.cardId || rule.assetId));
  const availableRules = eligibleRules.filter((rule) => !appliedSet.has(rule.id));
  const allSelected = availableRules.length > 0 && availableRules.every((rule) => selectedIds.has(rule.id));

  return (
    <section aria-label="고정 지출 적용" className="flex min-w-0 flex-col gap-2.5 overflow-x-hidden">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs leading-relaxed text-muted-foreground">고정 지출을 선택해서 현재 선택한 월의 지출 내역에 간단히 추가하세요.</p>
        {availableRules.length > 0 ? (
          <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => onSelectedIdsChange(allSelected ? new Set() : new Set(availableRules.map((rule) => rule.id)))}>
            {allSelected ? '전체 해제' : '전체 선택'}
          </Button>
        ) : null}
      </div>
      {availableRules.length ? (
        <div className="grid max-h-72 gap-2 overflow-y-auto overscroll-contain">
          {availableRules.map((rule) => {
            const amount = Number(rule.amount ?? '0') || 0;
            const discount = Number(rule.discountAmount ?? '0') || 0;
            const net = Math.max(0, amount - discount);
            const checked = selectedIds.has(rule.id);
            return (
              <label
                key={rule.id}
                className={cn('flex min-h-16 min-w-0 cursor-pointer items-center gap-3 rounded-xl border bg-card px-3 py-3', checked ? 'border-expense/60 bg-expense-tint/30' : 'border-border')}
              >
                <Checkbox
                  checked={checked}
                  aria-label={`${rule.payer || rule.title || '고정 지출'} 선택`}
                  onCheckedChange={(value) => {
                    const next = new Set(selectedIds);
                    if (value === true) next.add(rule.id);
                    else next.delete(rule.id);
                    onSelectedIdsChange(next);
                  }}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-sm font-semibold text-foreground">{rule.payer || rule.title || '고정 지출'}</span>
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {showMember ? <MemberAvatar ledgerId={ledgerId} memberId={rule.personId ?? rule.ownerMemberId} size="xs" variant="description" /> : null}
                    <span className="min-w-0 truncate">
                      {showMember ? '· ' : ''}매월 {rule.day}일
                      {rule.payer && rule.title && rule.title !== rule.payer ? ` · ${rule.title}` : ''}
                    </span>
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold text-expense tabular-nums">{formatWon(net)}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
          <p className="text-sm font-semibold text-foreground">{eligibleRules.length ? '모든 고정 지출 항목이 등록되었습니다.' : '적용할 고정 지출이 없어요.'}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {eligibleRules.length ? '선택한 월에 추가로 등록할 항목이 없습니다.' : '선택한 월에 적용할 수 있는 고정 지출을 등록해 주세요.'}
          </p>
        </div>
      )}
    </section>
  );
};

'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Button, Checkbox, cn } from '@repo/ui-core';
import { CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { BalanceReflectionDialog } from '@/shared/BalanceReflectionDialog';
import { INITIAL_DESIGN_ASSETS } from '@/shared/design-assets-store';
import { formatWon } from '@/shared/design-format';
import { completeConfirmationItems, useConfirmationItems } from '@/shared/design-transaction-confirmation';

const ACCOUNT_ASSET_ID_BY_NAME: Record<string, string> = {
  '생활비 계좌': 'account-living',
  '국민 입출금': 'account-kb-card'
};

const getAccountBalance = (account: string): number => {
  const assetId = ACCOUNT_ASSET_ID_BY_NAME[account];
  const asset = INITIAL_DESIGN_ASSETS.find((item) => item.id === assetId || item.name === account || item.kindLabel === account);
  return asset?.currentBalance ?? 0;
};

const formatConfirmationDate = (date: string) => date.slice(5).replace('-', '.');

type ConfirmationModalInnerProps = {
  onClose: () => void;
};

const ConfirmationModalInner = ({ onClose }: ConfirmationModalInnerProps) => {
  const items = useConfirmationItems();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(items.map((item) => item.id)));
  const [reviewOpen, setReviewOpen] = useState(false);

  const selectedItems = items.filter((item) => selected.has(item.id));
  const sections = [
    { key: 'income', label: '입금', toneClass: 'text-income', items: items.filter((item) => item.kind === 'income') },
    { key: 'expense', label: '지출', toneClass: 'text-expense', items: items.filter((item) => item.kind !== 'income') }
  ]
    .filter((section) => section.items.length > 0)
    .map((section) => ({
      ...section,
      items: [...section.items].sort((a, b) => b.date.localeCompare(a.date))
    }));

  const accounts = useMemo(() => {
    const result = new Map<string, number>();
    selectedItems.forEach((item) => result.set(item.account, (result.get(item.account) ?? 0) + (item.kind === 'income' ? item.amount : -item.amount)));
    return [...result];
  }, [selectedItems]);

  const toggleIds = (ids: string[], checked: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous);
      ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });

  const income = selectedItems.filter((item) => item.kind === 'income').reduce((sum, item) => sum + item.amount, 0);
  const expense = selectedItems.filter((item) => item.kind !== 'income').reduce((sum, item) => sum + item.amount, 0);

  return (
    <>
      <ResponsiveOverlayContent size="lg">
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>확인할 거래</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>입출금 예정일이 지난 거래 중 완료 처리할 내역을 선택해 주세요.</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>

        <ResponsiveOverlayBody className="flex flex-col gap-3">
          {items.length ? (
            <>
              <div className="flex shrink-0 items-center justify-between gap-3">
                <Checkbox
                  label="전체 선택"
                  checked={selected.size === items.length}
                  onCheckedChange={(checked) =>
                    toggleIds(
                      items.map((item) => item.id),
                      checked === true
                    )
                  }
                />
                <span className="text-xs font-medium text-muted-foreground tabular-nums">{selected.size}건 선택</span>
              </div>

              {sections.map((section) => {
                const sectionTotal = section.items.reduce((sum, item) => sum + item.amount, 0);
                return (
                  <section key={section.key} className="shrink-0 overflow-hidden rounded-xl border border-border bg-card">
                    <div className="flex items-center justify-between gap-2 bg-muted/40 px-3.5 py-2 text-xs font-bold">
                      <span className={section.toneClass}>
                        {section.label} <span className="font-medium text-muted-foreground tabular-nums">{section.items.length}건</span>
                      </span>
                      <span className={cn('tabular-nums', section.toneClass)}>{formatWon(sectionTotal)}</span>
                    </div>

                    <div className="divide-y divide-border border-t border-border/70">
                      {section.items.map((item) => (
                        <div key={item.id} className="flex items-center gap-1.5 px-2 py-2.5 sm:px-3">
                          <Checkbox aria-label={`${item.title} 선택`} checked={selected.has(item.id)} onCheckedChange={(checked) => toggleIds([item.id], checked === true)} />
                          <div className="min-w-0 flex-1 py-0.5">
                            <div className="text-[11px] font-medium text-muted-foreground tabular-nums">{formatConfirmationDate(item.date)}</div>
                            <div className="mt-0.5 text-sm font-semibold break-keep">{item.title}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">{item.account}</div>
                            <div className="mt-1 text-xs font-medium break-keep">
                              {item.status} → {item.kind === 'income' ? '입금 완료' : '납부 완료'}
                            </div>
                          </div>
                          <strong className={cn('shrink-0 text-sm tabular-nums', item.kind === 'income' ? 'text-income' : 'text-expense')}>{formatWon(item.amount)}</strong>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <CheckCircle2 className="size-9 text-primary" />
              <p className="font-bold">확인할 거래가 없어요</p>
            </div>
          )}
        </ResponsiveOverlayBody>

        <ResponsiveOverlayFooter className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            닫기
          </Button>
          {items.length > 0 ? (
            <Button type="button" disabled={!selected.size} onClick={() => setReviewOpen(true)}>
              확인
            </Button>
          ) : null}
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>

      {reviewOpen ? (
        <BalanceReflectionDialog
          title="자산 현황에 어떻게 반영할까요?"
          confirmLabel="완료 처리"
          items={accounts.map(([account, delta]) => ({
            kind: 'registration',
            id: account,
            title: account,
            amount: delta,
            signedAmount: true,
            defaultChecked: true,
            preview: { accountId: account, accountName: account, before: getAccountBalance(account), delta }
          }))}
          onConfirm={() => {
            completeConfirmationItems(selected);
            setSelected(new Set());
            setReviewOpen(false);
            if (selected.size === items.length) onClose();
          }}
          description="계좌 잔액에 반영하지 않아도 선택한 내역의 상태는 변경돼요."
          selectAllLabel="계좌 전체 선택"
          onClose={() => setReviewOpen(false)}
          summary={
            <div className="shrink-0 rounded-lg bg-muted/50 p-4">
              <div className="flex justify-between gap-4 py-1 text-sm">
                <span>입금 {selectedItems.filter((item) => item.kind === 'income').length}건</span>
                <strong className="text-income tabular-nums">{formatWon(income)}</strong>
              </div>
              <div className="flex justify-between gap-4 py-1 text-sm">
                <span>지출 {selectedItems.filter((item) => item.kind !== 'income').length}건</span>
                <strong className="text-expense tabular-nums">{formatWon(expense)}</strong>
              </div>
            </div>
          }
        />
      ) : null}
    </>
  );
};

export const TransactionConfirmationModal = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
      {open ? <ConfirmationModalInner onClose={() => onOpenChange(false)} /> : null}
    </ResponsiveOverlay>
  );
};

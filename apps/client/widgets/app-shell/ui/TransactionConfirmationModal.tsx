import {
  ResponsiveOverlay,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  ResponsiveOverlayContent,
  ResponsiveOverlayBody,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter
} from '@repo/ui-composition';
import { Button, Checkbox, cn } from '@repo/ui-core';
import { useState } from 'react';

import type { FundConfirmationsDto, ConfirmTransactionsRequest, FundConfirmationDto } from '@/shared/types';
import { BalanceReflectionDialog } from '@/shared/ui';

type Props = { selectAll: boolean; data: FundConfirmationsDto; pending: boolean; onClose: () => void; onDismissForToday?: () => void; onSave: (request: ConfirmTransactionsRequest) => void };
const won = (amount: bigint) => amount.toLocaleString('ko-KR').replace('-', '−') + '원';
const total = (items: FundConfirmationDto[]) => items.reduce((sum, item) => sum + BigInt(item.amount), BigInt(0));
const statusChange = (row: FundConfirmationDto) => {
  if (row.kind === 'income') return '입금 예정 → 입금 완료';
  const from = [row.preparationCount ? '납부 준비 필요' : '', row.pendingCount ? '납부 대기' : ''].filter(Boolean);
  return from.join(' · ') + ' → 납부 완료';
};
const toggle = (values: Set<string>, id: string) => {
  const next = new Set(values);
  if (!next.delete(id)) next.add(id);
  return next;
};

/** 월 구분 없이 미확인 거래를 선택하고 계좌별 순증감을 검토한다. */
export function TransactionConfirmationModal({ data: { items, accounts }, selectAll, pending, onClose, onDismissForToday, onSave }: Props) {
  const [selected, setSelected] = useState(() => new Set(selectAll ? items.map((item) => item.token) : []));
  const [reviewOpen, setReviewOpen] = useState(false);
  const names = new Map(accounts.map((account) => [account.id, account.name]));
  const sections = (
    [
      { kind: 'income', label: '입금', tone: 'text-income' },
      { kind: 'expense', label: '지출', tone: 'text-expense' }
    ] as const
  ).map((section) => {
    const rows = items.filter((item) => item.kind === section.kind);
    return { ...section, rows, chosen: rows.filter((item) => selected.has(item.token)) };
  });
  const changes = new Map<string, bigint>();
  for (const item of items) {
    if (!selected.has(item.token)) continue;
    const amount = BigInt(item.amount);
    changes.set(item.accountId, (changes.get(item.accountId) ?? BigInt(0)) + (item.kind === 'income' ? amount : -amount));
  }
  const affected = accounts.filter((account) => changes.has(account.id));
  return (
    <>
      <ResponsiveOverlay
        open
        onOpenChange={(open) => {
          if (!open && !pending && !reviewOpen) onClose();
        }}
      >
        <ResponsiveOverlayContent size="lg">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>확인할 거래</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>입출금 예정일이 지난 거래 중 완료 처리할 내역을 선택해 주세요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody className="flex flex-col gap-3">
            <div className="flex shrink-0 items-center justify-between gap-3">
              <Checkbox label="전체 선택" checked={selected.size === items.length} onCheckedChange={(value) => setSelected(new Set(value === true ? items.map((item) => item.token) : []))} />
              <span className="text-xs font-medium text-muted-foreground tabular-nums">{selected.size}건 선택</span>
            </div>
            {sections.map(({ kind, label, tone, rows }) =>
              rows.length ? (
                <section key={kind} className="shrink-0 overflow-hidden rounded-xl border border-border bg-card">
                  <div className="flex items-center justify-between gap-2 bg-muted/40 px-3.5 py-2 text-xs font-bold">
                    <span className={tone}>
                      {label} <span className="font-medium text-muted-foreground tabular-nums">{rows.length}건</span>
                    </span>
                    <span className={cn(tone, 'tabular-nums')}>{won(total(rows))}</span>
                  </div>
                  <div className="divide-y divide-border border-t border-border/70">
                    {rows.map((row) => (
                      <div key={row.token} className="flex items-center gap-1.5 px-2 py-2.5 sm:px-3">
                        <Checkbox aria-label={row.title + ' 선택'} checked={selected.has(row.token)} onCheckedChange={() => setSelected(toggle(selected, row.token))} />
                        <div className="min-w-0 flex-1 py-0.5 wrap-anywhere">
                          <div className="text-[11px] font-medium text-muted-foreground tabular-nums">{row.date.slice(5).replace('-', '.')}</div>
                          <div className="mt-0.5 text-sm font-semibold break-keep">{row.title}</div>
                          <div className="mt-0.5 text-xs text-muted-foreground">{names.get(row.accountId) ?? '잔액 반영 불가'}</div>
                          <div className="mt-1 text-xs font-medium break-keep">{statusChange(row)}</div>
                        </div>
                        <strong className={cn(tone, 'shrink-0 text-sm tabular-nums')}>{won(BigInt(row.amount))}</strong>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null
            )}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            {onDismissForToday ? (
              <Button type="button" variant="ghost" size="sm" onClick={onDismissForToday} className="cursor-pointer text-muted-foreground hover:text-foreground">
                오늘 하루 보지 않기
              </Button>
            ) : null}
            <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex">
              <Button type="button" variant="outline" onClick={onClose}>
                닫기
              </Button>
              <Button type="button" disabled={!selected.size} onClick={() => setReviewOpen(true)}>
                확인
              </Button>
            </div>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
      {reviewOpen ? (
        <BalanceReflectionDialog
          items={affected.map(({ id, name, balance }) => {
            const delta = Number(changes.get(id));
            return { id, title: name, amount: delta, amountTone: 'auto', signedAmount: true, defaultChecked: true, preview: { accountId: id, accountName: name, before: Number(balance), delta } };
          })}
          saving={pending}
          confirmLabel={pending ? '처리 중…' : '완료 처리'}
          unselectedNotice="입출금 내역만 완료 처리하고 계좌 잔액은 변경하지 않아요."
          onConfirm={(ids) => onSave({ tokens: Array.from(selected), accounts: affected.filter((a) => ids.includes(a.id)).map(({ id, version }) => ({ id, version })) })}
          description="계좌 잔액에 반영하지 않아도 선택한 내역의 상태는 변경돼요."
          selectAllLabel="계좌 전체 선택"
          onClose={() => setReviewOpen(false)}
          summary={
            <div className="shrink-0 rounded-lg bg-muted/50 p-4">
              {sections.map(({ kind, label, tone, chosen }) => (
                <div key={kind} className="flex justify-between gap-4 py-1 text-sm">
                  <span>
                    {label} {chosen.length}건
                  </span>
                  <strong className={cn(tone, 'tabular-nums')}>{won(total(chosen))}</strong>
                </div>
              ))}
            </div>
          }
        />
      ) : null}
    </>
  );
}

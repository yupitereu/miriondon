'use client';

import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NoticeBox } from '@repo/ui-core';
import { useState } from 'react';

import type { BalanceReflectionItem } from '../model/types';

import { formatSignedWon, formatWon } from '@/shared/lib';

/** 회수금 변경 시 계좌 잔액 반영 여부를 선택하는 확인 다이얼로그. */
export const BalanceReflectionDialog = ({ items, onClose, onConfirm }: { items: BalanceReflectionItem[]; onClose: () => void; onConfirm: (selectedIds: string[]) => void }) => {
  const [selected, setSelected] = useState(() => new Set(items.filter((item) => item.defaultChecked).map((item) => item.id)));

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>계좌 잔액에 반영할까요?</DialogTitle>
          <DialogDescription>내역을 저장할 때 계좌 잔액에도 반영할 항목을 선택해 주세요.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">{item.title}</p>
                  {item.detail ? <p className="mt-0.5 text-muted-foreground">{item.detail}</p> : null}
                </div>
                <div className="shrink-0 text-right">
                  <span className="block text-[10px] text-muted-foreground">{item.amountLabel}</span>
                  <span className="text-sm font-extrabold text-primary">{item.kind === 'recovery' ? formatSignedWon(item.amount) : formatWon(item.amount)}</span>
                </div>
              </div>
              <div className="mt-2 border-t border-border/70 pt-1.5">
                <Checkbox
                  label="계좌 잔액에 반영"
                  disabled={Boolean(item.unavailableReason)}
                  checked={selected.has(item.id)}
                  onCheckedChange={(checked) =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      if (checked === true) next.add(item.id);
                      else next.delete(item.id);
                      return next;
                    })
                  }
                />
                {item.unavailableReason ? <p className="mt-1 text-xs text-muted-foreground">{item.unavailableReason}</p> : null}
                {selected.has(item.id) && item.preview ? (
                  <div className="mt-1 rounded-md border border-border bg-muted/50 p-2.5">
                    <p className="text-xs font-medium text-muted-foreground">{item.preview.accountName}</p>
                    <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 tabular-nums">
                      <span className="min-w-0 whitespace-normal break-all text-left text-sm font-semibold text-foreground">{formatWon(item.preview.before)}</span>
                      <span aria-hidden="true" className="text-center text-muted-foreground">
                        →
                      </span>
                      <span className={`min-w-0 whitespace-normal break-all text-right text-base font-extrabold ${item.preview.delta < 0 ? 'text-expense' : 'text-income'}`}>
                        {formatWon(item.preview.before + item.preview.delta)}
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          {items.some((item) => item.unavailableReason || !selected.has(item.id)) ? (
            <NoticeBox variant="info" className="text-xs">
              선택하지 않은 항목은 내역만 저장하며 계좌 잔액은 변경되지 않아요.
            </NoticeBox>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button type="button" variant="expense" onClick={() => onConfirm([...selected])}>
            저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

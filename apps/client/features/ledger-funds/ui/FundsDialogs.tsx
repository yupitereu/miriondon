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
import { Button, Input, NumberInput } from '@repo/ui-core';
import { useState, type SubmitEvent } from 'react';

import { formatSignedWon, formatWon } from '@/shared/lib';
import type { FundAccountMetaDto, FundTransactionItemDto } from '@/shared/types';

type AdjustmentEditDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: FundAccountMetaDto | null;
  sourceAssetId: string | null;
  sourceAccountName: string;
  initialAdjustment: number;
  adjustmentMemo: string;
  groupTotal: number;
  transactions: readonly FundTransactionItemDto[];
  isPending?: boolean;
  onSave: (assetId: string, sourceAssetId: string | null, nextAdjustment: number, memo: string) => void;
};

export const AdjustmentEditDialog = ({
  open,
  onOpenChange,
  account,
  sourceAssetId,
  sourceAccountName,
  initialAdjustment,
  adjustmentMemo,
  groupTotal,
  transactions,
  isPending = false,
  onSave
}: AdjustmentEditDialogProps) => {
  const [amount, setAmount] = useState<number | null>(() => initialAdjustment);
  const [memo, setMemo] = useState(adjustmentMemo);

  if (!account) return null;

  const signedAdjustment = Math.trunc(amount ?? 0);
  const previewNeeded = Math.max(0, groupTotal + signedAdjustment);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(account.id, sourceAssetId, signedAdjustment, memo.trim());
  };

  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent size="xl" aria-describedby={undefined} preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>계좌별 현황</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>
              {sourceAccountName}에서 {account.name}(으)로 옮길 준비 금액의 조정을 수정해요.
            </ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>

          <ResponsiveOverlayBody className="gap-3">
            <section className="flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold text-foreground">
                거래 내역 <span className="font-normal text-muted-foreground">{transactions.length}건</span>
              </h3>
              <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {transactions.length ? (
                  transactions.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <span className="truncate font-semibold text-foreground">{item.merchant}</span>
                        <span className="truncate text-[11px] text-muted-foreground">
                          {item.dateLabel} · {item.paymentMethod}
                          {item.installmentLabel ? ` · ${item.installmentLabel}` : ''}
                        </span>
                        {item.memo ? <span className="truncate text-[11px] text-muted-foreground">{item.memo}</span> : null}
                      </div>
                      <span className="shrink-0 font-bold text-foreground tabular-nums">{formatWon(Number(item.amount) || 0)}</span>
                    </div>
                  ))
                ) : (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">해당 계좌 거래가 없어요.</p>
                )}
              </div>
            </section>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">조정 금액</span>
                {signedAdjustment !== 0 ? (
                  <button type="button" onClick={() => setAmount(0)} className="text-[11px] font-semibold text-primary hover:underline">
                    0원으로 초기화
                  </button>
                ) : null}
              </div>

              <NumberInput allowNegative aria-label="조정 금액" value={amount} onValueChange={setAmount} suffix="원" placeholder="예: -15,000 또는 15,000" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="fund-adjust-memo" className="text-xs font-semibold text-foreground">
                메모 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
              </label>
              <Input id="fund-adjust-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 지난달 납부 대기 취소 잔액" />
            </div>

            <div className="rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>거래 합계 {formatWon(groupTotal)}</span>
                <span>
                  조정 금액 {formatSignedWon(signedAdjustment)} · {signedAdjustment > 0 ? '준비 금액에 더해요' : signedAdjustment < 0 ? '준비 금액에서 빼요' : '변화 없음'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 font-bold text-foreground">
                <span>준비 필요 금액</span>
                <span className="text-sm text-primary">{formatWon(previewNeeded)}</span>
              </div>
            </div>
          </ResponsiveOverlayBody>

          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isPending}>
              {isPending ? '저장 중...' : '저장'}
            </Button>
          </ResponsiveOverlayFooter>
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

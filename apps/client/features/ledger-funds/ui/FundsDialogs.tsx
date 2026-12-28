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
import { Button, Input, NoticeBox, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { ArrowRight } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';

import { formatSignedWon, formatWon } from '@/shared/lib';
import type { FundAccountMetaDto, FundAdjustmentSummaryDto, FundSourceAccountDto, FundTransactionItemDto } from '@/shared/types';
import { AccountKindIcon } from '@/shared/ui';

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
  onStatusTransition?: (targetStatus: '납부 대기' | '납부 완료') => void;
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
  onSave,
  onStatusTransition
}: AdjustmentEditDialogProps) => {
  const [amount, setAmount] = useState<number | null>(() => initialAdjustment);
  const [memo, setMemo] = useState(adjustmentMemo);

  if (!account) return null;

  const signedAdjustment = Math.trunc(amount ?? 0);
  const previewNeeded = Math.max(0, groupTotal + signedAdjustment);
  const hasChanges = signedAdjustment !== initialAdjustment || memo.trim() !== adjustmentMemo.trim();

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
          </ResponsiveOverlayHeader>

          <ResponsiveOverlayBody className="gap-3">
            <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2.5 text-xs">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-muted-foreground">송금 계좌</p>
                <p className="truncate font-semibold text-foreground">{sourceAccountName}</p>
              </div>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-muted-foreground">결제 계좌</p>
                <p className="truncate font-semibold text-foreground">{account.name}</p>
              </div>
            </div>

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
                <div className="flex items-center gap-2 text-[11px] tabular-nums">
                  {signedAdjustment !== initialAdjustment ? (
                    <button type="button" onClick={() => setAmount(initialAdjustment)} className="font-medium text-muted-foreground hover:text-foreground hover:underline">
                      원래 금액 {formatSignedWon(initialAdjustment)}
                    </button>
                  ) : null}
                  {signedAdjustment !== 0 ? (
                    <button type="button" onClick={() => setAmount(0)} className="font-semibold text-primary hover:underline">
                      0원으로 초기화
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <NumberInput allowNegative aria-label="조정 금액" value={amount} onValueChange={setAmount} suffix="원" placeholder="예: -15,000 또는 15,000" />
                </div>
                <Button type="submit" variant="primary" size="md" className="shrink-0" disabled={isPending || !hasChanges}>
                  {isPending ? '저장 중...' : '저장'}
                </Button>
              </div>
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
                  조정 금액 {formatSignedWon(signedAdjustment)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 font-bold text-foreground">
                <span>준비 필요 금액</span>
                <span className="text-sm text-primary">{formatWon(previewNeeded)}</span>
              </div>
            </div>
          </ResponsiveOverlayBody>

          {onStatusTransition && transactions.length > 0 ? (
            <ResponsiveOverlayFooter className="grid w-full grid-cols-2 gap-2 sm:grid">
              <Button type="button" variant="outline" size="md" className="w-full" disabled={isPending} onClick={() => onStatusTransition('납부 완료')}>
                납부 완료로 변경
              </Button>
              <Button type="button" variant="primary" size="md" className="w-full" disabled={isPending} onClick={() => onStatusTransition('납부 대기')}>
                납부 대기로 변경
              </Button>
            </ResponsiveOverlayFooter>
          ) : null}
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

type AdjustmentCreateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceAccounts: readonly FundSourceAccountDto[];
  paymentAccounts: readonly FundAccountMetaDto[];
  adjustments: readonly FundAdjustmentSummaryDto[];
  isPending?: boolean;
  onSave: (assetId: string, sourceAssetId: string | null, nextAdjustment: number, memo: string) => void;
};

export const AdjustmentCreateDialog = ({
  open,
  onOpenChange,
  sourceAccounts,
  paymentAccounts,
  adjustments,
  isPending = false,
  onSave
}: AdjustmentCreateDialogProps) => {
  const nonCashSources = sourceAccounts.filter((acc) => !acc.isCash);
  const existingPairKeys = new Set(adjustments.filter((adj) => (Number(adj.amount) || 0) !== 0).map((adj) => `${adj.sourceAssetId ?? ''}:${adj.assetId}`));
  const initialPair = (() => {
    for (const src of nonCashSources) {
      for (const dst of paymentAccounts) {
        if (src.id !== dst.id && !existingPairKeys.has(`${src.id}:${dst.id}`)) {
          return { sourceId: src.id, targetId: dst.id };
        }
      }
    }
    const firstSource = nonCashSources[0]?.id ?? '';
    return { sourceId: firstSource, targetId: paymentAccounts.find((acc) => acc.id !== firstSource)?.id ?? paymentAccounts[0]?.id ?? '' };
  })();
  const [sourceId, setSourceId] = useState<string>(initialPair.sourceId);
  const [targetId, setTargetId] = useState<string>(initialPair.targetId);
  const [amount, setAmount] = useState<number | null>(null);
  const [memo, setMemo] = useState('');

  const sameAccount = Boolean(sourceId && targetId && sourceId === targetId);
  const existingAdjustment = adjustments.find((adj) => adj.assetId === targetId && (adj.sourceAssetId ?? null) === (sourceId || null));
  const currentVal = existingAdjustment ? Number(existingAdjustment.amount) || 0 : 0;
  const hasExistingAdjustment = currentVal !== 0;
  const signedAmount = Math.trunc(amount ?? 0);
  const canSubmit = Boolean(sourceId && targetId && !sameAccount && !hasExistingAdjustment && amount !== null && signedAmount !== 0 && !isPending);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    onSave(targetId, sourceId, signedAmount, memo.trim());
  };

  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent size="md" preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>조정 금액 등록</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>거래가 없는 계좌 경로에도 추후 옮길 준비 금액의 조정치를 미리 등록해요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>

          <ResponsiveOverlayBody className="gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="fund-create-adj-source" className="text-xs font-semibold text-foreground">
                송금 계좌
              </label>
              <Select
                value={sourceId}
                onValueChange={(next) => {
                  setSourceId(next);
                  if (next === targetId) {
                    const fallback = paymentAccounts.find((acc) => acc.id !== next);
                    if (fallback) setTargetId(fallback.id);
                  }
                }}
              >
                <SelectTrigger id="fund-create-adj-source">
                  <SelectValue placeholder="송금 계좌 선택" />
                </SelectTrigger>
                <SelectContent>
                  {nonCashSources.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      <span className="inline-flex items-center gap-1.5">
                        <AccountKindIcon name={acc.name} isCash={acc.isCash} />
                        <span>{acc.name}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="fund-create-adj-target" className="text-xs font-semibold text-foreground">
                결제 계좌 · 현금
              </label>
              <Select value={targetId} onValueChange={setTargetId}>
                <SelectTrigger id="fund-create-adj-target">
                  <SelectValue placeholder="결제 계좌 선택" />
                </SelectTrigger>
                <SelectContent>
                  {paymentAccounts
                    .filter((acc) => acc.id !== sourceId)
                    .map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        <span className="inline-flex items-center gap-1.5">
                          <AccountKindIcon name={acc.name} isCash={acc.isCash} />
                          <span>{acc.name}</span>
                        </span>
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            {hasExistingAdjustment ? (
              <NoticeBox variant="warning">
                이미 등록된 조정 금액(<strong className="font-bold tabular-nums">{formatSignedWon(currentVal)}</strong>)이 있는 경로예요. 목록에서 해당 경로를 눌러 수정해 주세요.
              </NoticeBox>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">조정 금액</span>
              <NumberInput allowNegative disabled={hasExistingAdjustment} aria-label="조정 금액" value={amount} onValueChange={setAmount} suffix="원" placeholder="예: -15,000 또는 15,000" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="fund-create-adj-memo" className="text-xs font-semibold text-foreground">
                메모 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
              </label>
              <Input id="fund-create-adj-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 지난달 이월 조정" />
            </div>
          </ResponsiveOverlayBody>

          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" disabled={!canSubmit}>
              {isPending ? '저장 중…' : '저장'}
            </Button>
          </ResponsiveOverlayFooter>
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

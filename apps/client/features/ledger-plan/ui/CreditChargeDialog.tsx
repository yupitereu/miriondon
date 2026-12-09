'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Button, cn } from '@repo/ui-core';
import { Check } from 'lucide-react';

import { CREDIT_PACK_OPTIONS, type CreditPackCode } from '../model/types';

export const CreditChargeDialog = ({
  open,
  onOpenChange,
  selectedPack,
  onSelectPack,
  isPending,
  onSubmit
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedPack: CreditPackCode;
  onSelectPack: (pack: CreditPackCode) => void;
  isPending: boolean;
  onSubmit: () => void;
}) => (
  <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
    <ResponsiveOverlayContent aria-describedby={undefined}>
      <ResponsiveOverlayHeader>
        <ResponsiveOverlayTitle>AI 크레딧 충전</ResponsiveOverlayTitle>
      </ResponsiveOverlayHeader>
      <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3.5">
        <div className="space-y-2" role="radiogroup" aria-label="크레딧 팩 선택">
          {CREDIT_PACK_OPTIONS.map((pack) => {
            const isSelected = selectedPack === pack.code;
            return (
              <button
                key={pack.code}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onSelectPack(pack.code)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
                  isSelected ? 'border-primary bg-primary-tint/70' : 'border-border bg-card hover:border-border-strong hover:bg-muted/35'
                )}
              >
                <div>
                  <p className="text-sm font-bold text-foreground tabular-nums">{pack.credits.toLocaleString()}C</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">유효기간 없이 가계부에서 사용</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-bold text-foreground tabular-nums">{pack.priceLabel}</span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex size-5 items-center justify-center rounded-full border',
                      isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong bg-background'
                    )}
                  >
                    {isSelected ? <Check className="size-3" /> : null}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </ResponsiveOverlayBody>
      <ResponsiveOverlayFooter>
        <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
          취소
        </Button>
        <Button type="button" disabled={isPending} onClick={onSubmit}>
          {isPending ? '충전 중…' : '결제하기'}
        </Button>
      </ResponsiveOverlayFooter>
    </ResponsiveOverlayContent>
  </ResponsiveOverlay>
);

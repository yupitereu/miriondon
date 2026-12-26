'use client';

import { CARD_PLATE_COLOR_OPTIONS, CARD_PLATE_LABEL_MAX_LENGTH, CARD_PLATE_ORIENTATION_OPTIONS, type CardPlateColor, type CardPlateOrientation } from '@repo/domain';
import { cn } from '@repo/ui-core';
import { Check, RectangleHorizontal, RectangleVertical } from 'lucide-react';
import { useId } from 'react';

import { CARD_PLATE_PRESETS, MiniCardPlate, getIssuerPlateStyle } from '@/entities/card';

/**
 * 카드 플레이트의 색상 프리셋(또는 카드사 기본값), 가로·세로 방향, 표시 레이블을 미리보기와 함께 선택하는 컴포넌트.
 */
export const CardPlateStylePicker = ({
  issuer,
  last4,
  cardType,
  color,
  orientation,
  label,
  onColorChange,
  onOrientationChange,
  onLabelChange
}: {
  issuer: string;
  last4: string;
  cardType: 'credit' | 'debit';
  color: CardPlateColor | null;
  orientation: CardPlateOrientation;
  label: string;
  onColorChange: (color: CardPlateColor | null) => void;
  onOrientationChange: (orientation: CardPlateOrientation) => void;
  onLabelChange: (label: string) => void;
}) => {
  const labelInputId = useId();
  const issuerDefault = getIssuerPlateStyle(issuer);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-[96px] w-[96px] shrink-0 items-center justify-center rounded-lg bg-background/80 ring-1 ring-border/70">
            <MiniCardPlate issuer={issuer} last4={last4 || '0000'} kind={cardType} color={color} orientation={orientation} label={label} size="lg" />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">플레이트 스타일</span>
            <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">목록과 카드 현황에 표시될 색상, 방향, 레이블이에요.</p>
            <div role="group" aria-label="카드 플레이트 방향" className="mt-0.5 inline-flex w-fit rounded-lg border border-border bg-card p-0.5">
              {CARD_PLATE_ORIENTATION_OPTIONS.map((option) => {
                const active = orientation === option.value;
                const Icon = option.value === 'horizontal' ? RectangleHorizontal : RectangleVertical;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onOrientationChange(option.value)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary',
                      active ? 'bg-primary text-primary-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={labelInputId} className="text-[11px] font-medium text-muted-foreground">
          플레이트 레이블 <span className="text-muted-foreground/70">(최대 2줄 · 비워두면 {issuerDefault.brandShort})</span>
        </label>
        <div className="relative h-14 w-full overflow-hidden rounded-lg border border-border-strong bg-card transition-colors focus-within:ring-2 focus-within:ring-ring/30 md:h-auto">
          <textarea
            id={labelInputId}
            rows={2}
            maxLength={CARD_PLATE_LABEL_MAX_LENGTH}
            placeholder={`예: ${issuerDefault.brandShort}\n생활비`}
            value={label}
            onChange={(event) => {
              const next = event.target.value.replace(/\r\n/g, '\n').split('\n').slice(0, 2).join('\n');
              onLabelChange(next);
            }}
            className="absolute inset-y-0 left-0 h-[calc(100%/0.875)] w-[calc(100%/0.875)] origin-top-left scale-[0.875] resize-none bg-transparent px-3.5 py-2.5 text-base leading-snug text-foreground placeholder:text-muted-foreground focus:outline-none md:static md:block md:h-auto md:w-full md:scale-100 md:px-3 md:py-2 md:text-sm"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">색상</span>
          <button
            type="button"
            aria-label="카드사 컬러"
            aria-pressed={color === null}
            title="카드사 컬러"
            onClick={() => onColorChange(null)}
            className={cn(
              'relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border bg-card px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary',
              color === null ? 'border-primary text-primary ring-2 ring-primary/20' : 'border-border-strong text-muted-foreground hover:text-foreground'
            )}
          >
            <span className={cn('size-3.5 rounded-full bg-linear-to-br ring-1 ring-inset', issuerDefault.isLight ? 'ring-slate-900/15' : 'ring-white/25', issuerDefault.gradientClass)} />
            <span>카드사 컬러</span>
          </button>
        </div>
        <div role="group" aria-label="카드 플레이트 색상" className="grid w-full grid-cols-6 justify-items-center gap-y-2.5 sm:grid-cols-9 md:grid-cols-12">
          {(
            [
              'obsidian', 'charcoal', 'slate', 'ash', 'cloud', 'silver', 'pearl', 'sand', 'champagne',
              'espresso', 'bronze', 'tangerine', 'amber', 'mustard', 'lemon', 'lime', 'olive', 'forest',
              'wine', 'rose', 'crimson', 'scarlet', 'coral', 'blush', 'plum', 'violet', 'lavender',
              'navy', 'indigo', 'ocean', 'sky', 'aqua', 'teal', 'emerald', 'mint', 'sage'
            ] as const
          ).map((value) => {
            const option = CARD_PLATE_COLOR_OPTIONS.find((item) => item.value === value);
            if (!option) return null;
            const preset = CARD_PLATE_PRESETS[option.value];
            const active = color === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-label={option.label}
                aria-pressed={active}
                title={option.label}
                onClick={() => onColorChange(option.value)}
                className={cn(
                  'inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-linear-to-br transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  preset.isLight ? 'ring-1 ring-inset ring-slate-900/15' : 'ring-1 ring-inset ring-white/20',
                  preset.gradientClass,
                  active && 'ring-2 ring-primary ring-offset-2 ring-offset-card'
                )}
              >
                {active ? <Check aria-hidden="true" className={cn('size-3.5 stroke-[3]', preset.isLight ? 'text-slate-900' : 'text-white')} /> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

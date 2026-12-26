'use client';

import { CARD_PLATE_COLOR_OPTIONS, CARD_PLATE_LABEL_LINE_MAX_LENGTH, CARD_PLATE_ORIENTATION_OPTIONS, type CardPlateColor, type CardPlateOrientation } from '@repo/domain';
import { Input, cn } from '@repo/ui-core';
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
  const labelLine1Id = useId();
  const labelLine2Id = useId();
  const issuerDefault = getIssuerPlateStyle(issuer);
  const [line1 = '', line2 = ''] = label.replace(/\r\n/g, '\n').split('\n');

  const updateLabelLines = (nextLine1: string, nextLine2: string) => {
    const clean1 = nextLine1.replace(/[\r\n]/g, '').slice(0, CARD_PLATE_LABEL_LINE_MAX_LENGTH);
    const clean2 = nextLine2.replace(/[\r\n]/g, '').slice(0, CARD_PLATE_LABEL_LINE_MAX_LENGTH);
    onLabelChange(clean2 ? `${clean1}\n${clean2}` : clean1);
  };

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
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            플레이트 레이블 <span className="text-muted-foreground/70">(줄당 최대 {CARD_PLATE_LABEL_LINE_MAX_LENGTH}자 · 비워두면 {issuerDefault.brandShort})</span>
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Input
            id={labelLine1Id}
            aria-label="플레이트 레이블 첫째 줄"
            maxLength={CARD_PLATE_LABEL_LINE_MAX_LENGTH}
            placeholder={`1줄 (예: ${issuerDefault.brandShort})`}
            value={line1}
            onChange={(event) => updateLabelLines(event.target.value, line2)}
          />
          <Input
            id={labelLine2Id}
            aria-label="플레이트 레이블 둘째 줄"
            maxLength={CARD_PLATE_LABEL_LINE_MAX_LENGTH}
            placeholder="2줄 (예: 생활비)"
            value={line2}
            onChange={(event) => updateLabelLines(line1, event.target.value)}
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

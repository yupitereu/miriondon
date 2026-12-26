'use client';

import { Badge, cn } from '@repo/ui-core';
import { CheckCircle2, Circle, MousePointerClick } from 'lucide-react';
import { useState } from 'react';

import { renderLandingNumbers } from './landing-numbers';

import { formatWon } from '@/shared/lib';

const TOTAL_AMOUNT = 120_000;
const PEOPLE_OPTIONS = [2, 3, 4, 6] as const;

export const LandingSplitBillSimulator = () => {
  const [people, setPeople] = useState<(typeof PEOPLE_OPTIONS)[number]>(3);
  const [recovered, setRecovered] = useState(false);

  const myShare = Math.round(TOTAL_AMOUNT / people);
  const receivable = TOTAL_AMOUNT - myShare;

  return (
    <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-foreground">{renderLandingNumbers('11.22 모임 저녁 결제')}</span>
        <div className="inline-flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-bold text-primary ring-1 ring-inset ring-primary/20">
            <MousePointerClick aria-hidden="true" className="size-3 shrink-0" />
            직접 눌러 체험
          </span>
          <span className="font-bold text-foreground tabular-nums">{formatWon(TOTAL_AMOUNT)}</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">함께 나눈 인원</span>
        <div role="group" aria-label="함께 나눈 인원 선택" className="inline-flex items-center gap-1 rounded-full bg-muted p-0.5 ring-1 ring-inset ring-border/70">
          {PEOPLE_OPTIONS.map((count) => {
            const active = people === count;
            return (
              <button
                key={count}
                type="button"
                aria-pressed={active}
                onClick={() => setPeople(count)}
                className={cn(
                  'cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums transition-all focus-visible:outline-2 focus-visible:outline-primary',
                  active ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
                )}
              >
                {count}명
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-border/70 pt-2.5">
        <div className="flex flex-col justify-between rounded-xl bg-expense-tint/35 px-3 py-2.5 ring-1 ring-inset ring-expense/20">
          <span className="block text-[11px] font-medium text-muted-foreground">내 순생활비</span>
          <span className="mt-1 block text-sm font-extrabold text-expense tabular-nums">{formatWon(myShare)}</span>
          <span className="mt-1 block text-[10px] text-muted-foreground">내 지출 통계 반영</span>
        </div>
        <button
          type="button"
          aria-pressed={recovered}
          onClick={() => setRecovered((prev) => !prev)}
          className={cn(
            'flex cursor-pointer flex-col justify-between rounded-xl border px-3 py-2.5 text-left transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-primary',
            recovered
              ? 'border-positive/40 bg-positive-tint/45 hover:border-positive/65 hover:bg-positive-tint/60'
              : 'border-dashed border-warning/65 bg-warning-tint/25 hover:border-warning hover:bg-warning-tint/40'
          )}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">받을 돈</span>
            <Badge size="sm" variant={recovered ? 'positive' : 'warning'}>
              {recovered ? '회수 완료' : '미회수'}
            </Badge>
          </div>
          <span className={cn('mt-1 block text-sm font-extrabold tabular-nums', recovered ? 'text-positive' : 'text-primary')}>{formatWon(receivable)}</span>
          <span className={cn('mt-1 inline-flex items-center gap-1 text-[10px] font-semibold', recovered ? 'text-positive' : 'text-primary')}>
            {recovered ? <CheckCircle2 aria-hidden="true" className="size-3 shrink-0" /> : <Circle aria-hidden="true" className="size-3 shrink-0" />}
            {recovered ? '수입 미반영 · 되돌리기' : '눌러서 회수 완료 처리'}
          </span>
        </button>
      </div>
    </div>
  );
};

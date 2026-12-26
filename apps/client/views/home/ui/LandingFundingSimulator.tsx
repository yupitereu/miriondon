'use client';

import { Badge, cn } from '@repo/ui-core';
import { CheckCircle2, Circle, MousePointerClick } from 'lucide-react';
import { useState } from 'react';

import { renderLandingNumbers } from './landing-numbers';

import { formatWon } from '@/shared/lib';

type FundingStatus = 'prepare' | 'ready';

type FundingItem = {
  id: string;
  label: string;
  amount: number;
  initialStatus: FundingStatus;
};

const INITIAL_FUNDING_ITEMS: readonly FundingItem[] = [
  { id: 'telecom', label: '11.20 통신요금', amount: 55_000, initialStatus: 'ready' },
  { id: 'hospital', label: '11.21 병원 진료', amount: 64_000, initialStatus: 'ready' },
  { id: 'mart', label: '11.24 마트 장보기', amount: 32_000, initialStatus: 'prepare' },
  { id: 'fuel', label: '11.25 주유', amount: 18_000, initialStatus: 'prepare' }
];

export const LandingFundingSimulator = () => {
  const [statuses, setStatuses] = useState<Record<string, FundingStatus>>(() => Object.fromEntries(INITIAL_FUNDING_ITEMS.map((item) => [item.id, item.initialStatus])));

  const toggleItem = (id: string) => {
    setStatuses((prev) => ({
      ...prev,
      [id]: prev[id] === 'prepare' ? 'ready' : 'prepare'
    }));
  };

  const prepareTotal = INITIAL_FUNDING_ITEMS.reduce((sum, item) => (statuses[item.id] === 'prepare' ? sum + item.amount : sum), 0);
  const allReady = prepareTotal === 0;

  return (
    <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-foreground">KB국민ONE 통장 · 카드 결제 계좌</p>
          <p className="mt-1 text-muted-foreground tabular-nums">{renderLandingNumbers('다음 출금일 · 12.14 (공휴일 반영)')}</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-primary-tint px-2.5 py-1 text-[11px] font-bold text-primary ring-1 ring-inset ring-primary/20">
          <MousePointerClick aria-hidden="true" className="size-3 shrink-0" />
          항목을 눌러 상태 전환
        </span>
      </div>
      <div className="space-y-1.5 border-t border-border/70 pt-2.5">
        {INITIAL_FUNDING_ITEMS.map((item) => {
          const isReady = statuses[item.id] === 'ready';
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isReady}
              onClick={() => toggleItem(item.id)}
              className={cn(
                'flex w-full cursor-pointer flex-wrap items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary',
                isReady
                  ? 'border-positive/30 bg-positive-tint/35 hover:border-positive/55 hover:bg-positive-tint/55'
                  : 'border-dashed border-primary/40 bg-primary-tint/30 hover:border-primary/65 hover:bg-primary-tint/50'
              )}
            >
              {isReady ? <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-positive" /> : <Circle aria-hidden="true" className="size-4 shrink-0 text-primary/70" />}
              <span className="min-w-0 flex-1 break-keep font-medium text-foreground">{renderLandingNumbers(item.label)}</span>
              <Badge size="sm" variant={isReady ? 'positive' : 'wine'}>
                {isReady ? '납부 대기' : '납부 준비'}
              </Badge>
              <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">{formatWon(item.amount)}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <p className="font-semibold text-foreground">{allReady ? '이체 준비 완료 · 추가 이체 없음' : '납부 준비 합계 · 계좌로 옮길 금액'}</p>
        <span className={cn('text-sm font-extrabold tabular-nums transition-colors', allReady ? 'text-positive' : 'text-primary')}>{formatWon(prepareTotal)}</span>
      </div>
    </div>
  );
};

'use client';

import { PaymentStatusChip } from '@repo/ui-composition';
import { Badge, cn } from '@repo/ui-core';
import { MousePointerClick } from 'lucide-react';
import { useState } from 'react';

import { LandingNotice } from './LandingNotice';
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
  { id: 'telecom', label: '11.20 통신요금', amount: 35_000, initialStatus: 'ready' },
  { id: 'hospital', label: '11.21 병원 진료', amount: 45_000, initialStatus: 'ready' },
  { id: 'mart', label: '11.24 마트 장보기', amount: 70_000, initialStatus: 'prepare' },
  { id: 'fuel', label: '11.25 주유', amount: 50_000, initialStatus: 'prepare' }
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
  const total = INITIAL_FUNDING_ITEMS.reduce((sum, item) => sum + item.amount, 0);

  return (
    <div className="space-y-2.5 rounded-2xl bg-card/95 p-5 text-sm shadow-sm ring-1 ring-inset ring-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-foreground">결제 통장에 얼마나 옮겨 뒀나요?</p>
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
              <PaymentStatusChip decorative tone={isReady ? 'waiting' : 'action'} label={isReady ? '납부 대기' : '납부 준비 필요'} />
              <span className="min-w-0 flex-1 break-keep font-medium text-foreground">{renderLandingNumbers(item.label)}</span>
              <Badge size="sm" variant={isReady ? 'positive' : 'wine'}>
                {isReady ? '납부 대기' : '납부 준비 필요'}
              </Badge>
              <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">{formatWon(item.amount)}</span>
            </button>
          );
        })}
      </div>
      <div className="flex justify-between">
        <span>카드값</span>
        <b>{formatWon(total)}</b>
      </div>
      <div className="flex justify-between">
        <span>이미 옮긴 돈</span>
        <b>− {formatWon(total - prepareTotal)}</b>
      </div>
      <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <p className="font-semibold text-foreground">더 옮길 돈</p>
        <span className={cn('text-sm font-extrabold tabular-nums transition-colors', allReady ? 'text-positive' : 'text-primary')}>{formatWon(prepareTotal)}</span>
      </div>
      <LandingNotice complete={allReady}>
        {allReady ? (
          '납부 대기 · 돈을 다 옮겼어요. 실제 출금 후 납부 완료로 표시하세요.'
        ) : (
          <>
            납부 준비 필요 · <strong>{formatWon(prepareTotal)}</strong>을 결제 통장으로 옮겨 주세요.
          </>
        )}
      </LandingNotice>
      <p className="text-xs leading-relaxed text-muted-foreground">이체는 은행 앱에서 직접 하고, 옮긴 내역은 미리온돈에 표시해 주세요.</p>
    </div>
  );
};

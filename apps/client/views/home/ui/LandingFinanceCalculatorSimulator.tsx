'use client';

import { LandingActionHint } from './LandingActionHint';

import { formatWon } from '@/shared/lib';
import { FloatingCalculator } from '@/widgets/app-shell';

const ITEMS = [
  { id: 'stay', label: '숙소', amount: 128_000 },
  { id: 'train', label: '기차표', amount: 46_500 },
  { id: 'phone', label: '휴대폰 요금', amount: 55_000 },
  { id: 'restaurant', label: '여행지 식당', amount: 32_000 }
] as const;

/** 서비스의 실제 플로팅 계산기를 체험 섹션에 그대로 배치해 금액 선택과 계산을 시연한다. */
export const LandingFinanceCalculatorSimulator = () => (
  <div className="space-y-3 text-sm tabular-nums">
    <LandingActionHint>아래 ‘화면에서 금액 선택’을 누른 뒤 여행 경비를 골라 보세요.</LandingActionHint>
    <ul className="grid grid-cols-2 gap-2">
      {ITEMS.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-2 rounded-xl border border-border bg-card px-3 py-2 text-left">
          <span className="text-xs text-muted-foreground">{item.label}</span>
          <strong className="font-bold text-foreground">{formatWon(item.amount)}</strong>
        </li>
      ))}
    </ul>
    <FloatingCalculator embedded />
    <p className="text-xs text-muted-foreground">금액을 고른 뒤 ✓를 눌러 적용해 보세요. 합계가 나온 뒤 =, ÷ 2 = 으로 나눠 볼 수 있어요.</p>
  </div>
);

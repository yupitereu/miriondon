'use client';

import { Badge, cn } from '@repo/ui-core';
import { CheckCircle2, Circle, MousePointerClick } from 'lucide-react';
import { useState } from 'react';

import { LandingNotice } from './LandingNotice';

import { formatWon } from '@/shared/lib';

const TOTAL_AMOUNT = 120_000;
const friends = [
  { name: '지민', amount: 18_000 },
  { name: '현우', amount: 23_000 },
  { name: '수진', amount: 16_000 },
  { name: '민준', amount: 24_000 },
  { name: '유나', amount: 19_000 }
];
const receivable = friends.reduce((sum, friend) => sum + friend.amount, 0);
const myShare = TOTAL_AMOUNT - receivable;

export const LandingSplitBillSimulator = () => {
  const [received, setReceived] = useState(['지민', '현우']);
  const collected = friends.reduce((sum, friend) => (received.includes(friend.name) ? sum + friend.amount : sum), 0);
  const remaining = receivable - collected;

  return (
    <div className="space-y-4 rounded-2xl bg-card p-4 text-sm shadow-sm ring-1 ring-inset ring-border/70 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
        <span>여섯 명이 나눠 낸 저녁값</span>
        <span>카드 결제액 {formatWon(TOTAL_AMOUNT)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 tabular-nums">
        <div className="rounded-xl bg-expense-tint/35 p-3">
          <p className="text-xs text-muted-foreground">내 식비</p>
          <strong className="mt-1 block text-lg text-expense">{formatWon(myShare)}</strong>
        </div>
        <div aria-live="polite" aria-atomic="true" className={cn('rounded-xl p-3', remaining ? 'bg-primary-tint' : 'bg-positive-tint')}>
          <p className="text-xs text-muted-foreground">더 받을 돈</p>
          <strong className={cn('mt-1 block text-lg', remaining ? 'text-primary' : 'text-positive')}>{formatWon(remaining)}</strong>
        </div>
      </div>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <b>친구별 정산</b>
          <span className="text-xs font-semibold text-positive">
            {friends.length}명 중 {received.length}명 회수 완료
          </span>
        </div>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <MousePointerClick aria-hidden className="size-4 shrink-0" />
          돈을 보낸 친구를 눌러 보세요.
        </p>
        <ul className="mt-2 divide-y divide-border">
          {friends.map(({ name, amount }) => {
            const done = received.includes(name);
            const Icon = done ? CheckCircle2 : Circle;
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={done}
                  onClick={() => setReceived((prev) => (prev.includes(name) ? prev.filter((friend) => friend !== name) : [...prev, name]))}
                  className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-lg px-1 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <Icon aria-hidden className={cn('size-4', done ? 'text-positive' : 'text-muted-foreground')} />
                  <b>{name}</b>
                  <span className="ml-auto tabular-nums">{formatWon(amount)}</span>
                  <Badge size="sm" className="w-16 justify-center" variant={done ? 'positive' : 'warning'}>
                    {done ? '회수 완료' : '미회수'}
                  </Badge>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap justify-between gap-1 border-t border-border pt-3 font-semibold">
          <span>{remaining ? '지금까지 받은 돈' : '모두 받았어요'}</span>
          <span className="text-positive">{formatWon(collected)}</span>
        </div>
      </div>
      <LandingNotice>
        <strong className="mb-1 block">내 지출 통계에는 내 몫인 {formatWon(myShare)}만 잡혀요.</strong>
        카드 결제 계좌에 준비할 돈은 그대로 <strong>{formatWon(TOTAL_AMOUNT)}</strong>이에요.
      </LandingNotice>
    </div>
  );
};

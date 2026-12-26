'use client';

import { Badge, cn } from '@repo/ui-core';
import { CheckCircle2, Eye, Lock, MousePointerClick, Search } from 'lucide-react';
import { useState } from 'react';

import { renderLandingNumbers } from './landing-numbers';

import { formatWon } from '@/shared/lib';

const DemoHint = ({ label }: { label: string }) => (
  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-bold text-primary ring-1 ring-inset ring-primary/20">
    <MousePointerClick aria-hidden="true" className="size-3 shrink-0" />
    {label}
  </span>
);

/* 1. 할부 청구표와 카드사별 선결제 */
type PrepayMode = 'even' | 'front';

export const LandingInstallmentSimulator = () => {
  const [mode, setMode] = useState<PrepayMode>('even');
  const [prepayApplied, setPrepayApplied] = useState(true);

  const base = 200_000;
  const rows = [
    { label: '12월 청구 (4/6)', amount: !prepayApplied ? base : mode === 'even' ? 150_000 : 50_000 },
    { label: '01월 청구 (5/6)', amount: !prepayApplied ? base : mode === 'even' ? 150_000 : base },
    { label: '02월 청구 (6/6)', amount: !prepayApplied ? base : mode === 'even' ? 150_000 : base }
  ];

  return (
    <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-bold text-foreground">노트북 구매</span>
          <Badge size="sm" variant="neutral">
            {renderLandingNumbers('4/6회차')}
          </Badge>
        </div>
        <DemoHint label="방식 전환" />
      </div>

      <div role="group" aria-label="선결제 반영 방식" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-0.5 ring-1 ring-inset ring-border/70">
        {(
          [
            { id: 'even', label: '균등 분할' },
            { id: 'front', label: '앞 회차 차감' }
          ] as const
        ).map((opt) => {
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => setMode(opt.id)}
              className={cn(
                'cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition-all focus-visible:outline-2 focus-visible:outline-primary',
                active ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        aria-pressed={prepayApplied}
        onClick={() => setPrepayApplied((prev) => !prev)}
        className={cn(
          'flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left tabular-nums transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary',
          prepayApplied
            ? 'border-primary/35 bg-primary-tint/35 hover:border-primary/60 hover:bg-primary-tint/55'
            : 'border-dashed border-border-strong bg-muted/45 hover:border-primary/40 hover:bg-muted/70'
        )}
      >
        <span className="text-[11px] font-semibold text-foreground">{prepayApplied ? '원금 선결제 반영 중' : '원금 선결제 적용해 보기'}</span>
        <span className={cn('font-extrabold', prepayApplied ? 'text-primary' : 'text-muted-foreground')}>{prepayApplied ? '−150,000원' : '+적용'}</span>
      </button>

      <div className="space-y-1.5 border-t border-border/70 pt-2.5 tabular-nums">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{renderLandingNumbers(row.label)}</span>
            <span className="font-semibold text-foreground">
              {row.amount < base ? <span className="mr-1.5 text-[11px] font-normal text-muted-foreground line-through">{formatWon(base)}</span> : null}
              {formatWon(row.amount)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* 2. 출금 전 계좌 잔액 부족도 미리 체크 */
export const LandingAccountBalanceSimulator = () => {
  const [filled, setFilled] = useState(false);
  const kbBalance = filled ? 1_326_500 : 1_100_000;
  const kbRequired = 1_326_500;
  const isShort = kbBalance < kbRequired;

  return (
    <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
      <div className={cn('space-y-2 rounded-2xl border bg-card p-3.5 shadow-xs tabular-nums transition-colors', isShort ? 'border-destructive/35' : 'border-positive/35')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold text-foreground">{renderLandingNumbers('KB 국민ONE 통장')}</p>
          <button
            type="button"
            aria-pressed={filled}
            onClick={() => setFilled((prev) => !prev)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-primary',
              isShort
                ? 'bg-destructive-tint text-destructive ring-1 ring-inset ring-destructive/30 hover:bg-destructive hover:text-destructive-foreground'
                : 'bg-positive-tint text-positive ring-1 ring-inset ring-positive/30 hover:bg-positive-tint/80'
            )}
          >
            {isShort ? <MousePointerClick aria-hidden="true" className="size-3 shrink-0" /> : <CheckCircle2 aria-hidden="true" className="size-3 shrink-0" />}
            {isShort ? '226,500원 채우기' : '채우기 되돌리기'}
          </button>
        </div>
        <div className="space-y-1 border-t border-border/70 pt-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <span>현재 잔액</span>
              <Badge size="sm" variant={isShort ? 'destructive' : 'positive'} className="font-bold">
                {renderLandingNumbers(isShort ? '226,500원 부족' : '충분')}
              </Badge>
            </span>
            <span className="font-semibold text-foreground">{formatWon(kbBalance)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-1.5">
            <span className="text-muted-foreground">{renderLandingNumbers('11월 남은 납부액')}</span>
            <span className={cn('font-extrabold', isShort ? 'text-destructive' : 'text-primary')}>{formatWon(kbRequired)}</span>
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-2xl border border-border bg-card p-3.5 shadow-xs tabular-nums">
        <p className="font-bold text-foreground">신한 주거래 통장</p>
        <div className="space-y-1 border-t border-border/70 pt-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <span>현재 잔액</span>
              <Badge size="sm" variant="positive" className="font-bold">
                충분
              </Badge>
            </span>
            <span className="font-semibold text-foreground">620,000원</span>
          </div>
          <div className="flex items-baseline justify-between gap-1.5">
            <span className="text-muted-foreground">{renderLandingNumbers('11월 남은 납부액')}</span>
            <span className="font-extrabold text-primary">567,300원</span>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 3. 카드 상품 검색 · AI로 조건 자동 채우기 */
const CARD_SEARCH_SAMPLES = [
  { id: 'shinhan', name: '신한 Mr.Life', tiers: '30만 · 50만 · 100만원', rule: '할인 후 결제액 반영' },
  { id: 'hyundai', name: '현대카드 M', tiers: '50만 · 100만원', rule: '적립 제외 업종 자동 반영' }
] as const;

export const LandingCardSearchSimulator = () => {
  const [selectedId, setSelectedId] = useState<(typeof CARD_SEARCH_SAMPLES)[number]['id']>('shinhan');
  const selected = CARD_SEARCH_SAMPLES.find((card) => card.id === selectedId) ?? CARD_SEARCH_SAMPLES[0];

  return (
    <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="예시 카드 선택" className="inline-flex flex-wrap items-center gap-1">
          {CARD_SEARCH_SAMPLES.map((card) => {
            const active = card.id === selectedId;
            return (
              <button
                key={card.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(card.id)}
                className={cn(
                  'cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition-all focus-visible:outline-2 focus-visible:outline-primary',
                  active ? 'bg-primary text-primary-foreground shadow-xs' : 'bg-muted text-muted-foreground hover:text-foreground'
                )}
              >
                {card.name}
              </button>
            );
          })}
        </div>
        <DemoHint label="카드 전환" />
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-border/80 bg-background px-3 py-2">
        <Search aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate font-semibold text-foreground">{selected.name}</span>
        <Badge size="sm" variant="income" className="ml-auto shrink-0">
          AI 탐색 완료
        </Badge>
      </div>

      <div className="space-y-1.5 rounded-xl bg-muted/45 p-3 tabular-nums">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">전월 실적 구간</span>
          <span className="font-bold text-foreground">{renderLandingNumbers(selected.tiers)}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">할인 거래 실적</span>
          <span className="font-semibold text-foreground">{selected.rule}</span>
        </div>
      </div>
    </div>
  );
};

/* 4. 다중 기간 카드 실적 자동 집계 (LandingFeatures.test.tsx 기본 텍스트 호환) */
export const LandingCardPerformanceSimulator = () => {
  const [includePlanned, setIncludePlanned] = useState(false);

  const monthAmount = includePlanned ? 1_000_000 : 740_000;
  const annualAmount = includePlanned ? 4_510_000 : 4_250_000;
  const annualPct = Math.min(100, Math.round((annualAmount / 6_000_000) * 100));
  const steps = includePlanned
    ? [
        { amount: '50만', fill: '100%', achieved: true },
        { amount: '100만', fill: '100%', achieved: true },
        { amount: '150만', fill: '0%', achieved: false }
      ]
    : [
        { amount: '50만', fill: '100%', achieved: true },
        { amount: '100만', fill: '48%', achieved: false },
        { amount: '150만', fill: '0%', achieved: false }
      ];

  return (
    <div className="space-y-3 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-foreground">{renderLandingNumbers('11월 실적')}</span>
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-foreground tabular-nums">{formatWon(monthAmount)}</span>
            <Badge size="sm" variant="positive">
              {renderLandingNumbers(includePlanned ? '2단계 달성' : '1단계 달성')}
            </Badge>
            <button
              type="button"
              aria-pressed={includePlanned}
              onClick={() => setIncludePlanned((prev) => !prev)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-primary',
                includePlanned ? 'bg-primary text-primary-foreground shadow-xs' : 'bg-primary-tint text-primary ring-1 ring-inset ring-primary/20 hover:bg-primary-tint/80'
              )}
            >
              <MousePointerClick aria-hidden="true" className="size-3 shrink-0" />
              {includePlanned ? '예정 제외' : '예정 +26만 반영'}
            </button>
          </div>
        </div>
        <div className="relative flex h-1.5 w-full items-center">
          {steps.map((step, index) => (
            <div key={step.amount} className="relative flex-1">
              <div className={cn('h-1.5 w-full overflow-hidden bg-muted', index === 0 && 'rounded-l-full', index === steps.length - 1 && 'rounded-r-full')}>
                <div className="h-full bg-linear-to-r from-primary/85 to-primary transition-all duration-300" style={{ width: step.fill }} />
              </div>
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-1/2 right-0 z-10 size-2 -translate-y-1/2 translate-x-1/2 rounded-full transition-colors',
                  step.achieved ? 'bg-primary' : 'border border-border-strong bg-card'
                )}
              />
            </div>
          ))}
        </div>
        <div className="flex w-full text-[10px] tabular-nums">
          {steps.map((step) => (
            <span key={step.amount} className={cn('flex-1 text-right', step.achieved ? 'font-semibold text-positive' : 'text-muted-foreground')}>
              {renderLandingNumbers(step.amount)}
            </span>
          ))}
        </div>
      </div>
      <div className="space-y-1.5 border-t border-border/70 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-foreground">연간 실적</span>
          <span className="font-semibold text-foreground tabular-nums">{renderLandingNumbers(`${annualAmount.toLocaleString('ko-KR')} / 6,000,000원`)}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-linear-to-r from-primary/85 to-primary transition-all duration-300" style={{ width: `${annualPct}%` }} />
        </div>
      </div>
    </div>
  );
};

/* 5. 이번 달 받은 할인·적립 혜택 한눈에 */
const BENEFIT_CARDS = [
  {
    id: 'shinhan',
    name: '신한 Mr.Life',
    discount: 12_000,
    points: 3_200,
    merchants: [
      { merchant: 'SKT 자동이체', discount: 5_000, points: 0 },
      { merchant: 'GS25 편의점', discount: 4_000, points: 1_200 },
      { merchant: '도시가스 자동이체', discount: 3_000, points: 2_000 }
    ]
  },
  {
    id: 'hyundai',
    name: '현대카드 M',
    discount: 8_500,
    points: 4_100,
    merchants: [
      { merchant: '쿠팡', discount: 4_500, points: 2_100 },
      { merchant: '스타벅스', discount: 4_000, points: 2_000 }
    ]
  }
] as const;
const TOTAL_BENEFIT = BENEFIT_CARDS.reduce((sum, card) => sum + card.discount + card.points, 0);

export const LandingCardBenefitSimulator = () => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = BENEFIT_CARDS.find((card) => card.id === selectedId) ?? null;

  return (
    <div className="space-y-3 text-xs tabular-nums">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {BENEFIT_CARDS.map((card) => {
          const active = card.id === selectedId;
          return (
            <button
              key={card.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedId((prev) => (prev === card.id ? null : card.id))}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-2 rounded-2xl border p-4 text-left shadow-xs transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary',
                active ? 'border-primary/45 bg-primary-tint/35 ring-1 ring-inset ring-primary/20' : 'border-border/70 bg-card/95 hover:border-primary/35 hover:bg-card'
              )}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span className="truncate font-bold text-foreground">{card.name}</span>
                {active ? (
                  <Badge size="sm" variant="wine">
                    내역
                  </Badge>
                ) : null}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5">
                <span className="font-bold text-positive">{formatWon(card.discount)}</span>
                <span aria-hidden="true" className="text-border-strong">
                  ·
                </span>
                <span className="font-bold text-primary">{card.points.toLocaleString('ko-KR')}P</span>
              </span>
            </button>
          );
        })}
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-primary-tint/60 p-4 ring-1 ring-inset ring-primary/20">
          <span className="inline-flex flex-col gap-0.5">
            <span className="font-semibold text-foreground">이번 달 총 혜택</span>
            <span className="text-[11px] font-medium text-muted-foreground">카드를 눌러 가맹점 내역 보기</span>
          </span>
          <span className="text-sm font-extrabold text-primary">{formatWon(TOTAL_BENEFIT)} 상당</span>
        </div>
      </div>

      {selected ? (
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card/95 shadow-xs">
          <div className="flex items-center justify-between gap-2 bg-muted/40 px-4 py-2.5">
            <span className="font-bold text-foreground">
              {selected.name} · 가맹점별 받은 혜택 ({selected.merchants.length}곳)
            </span>
            <button type="button" onClick={() => setSelectedId(null)} className="cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-foreground">
              닫기
            </button>
          </div>
          <ul className="divide-y divide-border/70">
            {selected.merchants.map((item) => (
              <li key={item.merchant} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 font-medium text-foreground">{item.merchant}</span>
                <span className="inline-flex shrink-0 items-center gap-2">
                  {item.discount > 0 ? <span className="font-bold text-positive">할인 {formatWon(item.discount)}</span> : null}
                  {item.points > 0 ? <span className="font-bold text-primary">적립 {item.points.toLocaleString('ko-KR')}P</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
};

/* 6. 가족별 자산 구분부터 비공개 공동 가계부까지 */
export const LandingFamilyLedgerSimulator = () => {
  const [viewer, setViewer] = useState<'owner' | 'member'>('owner');
  const isOwner = viewer === 'owner';

  return (
    <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="열람 시점 선택" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={isOwner}
            onClick={() => setViewer('owner')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold transition-all focus-visible:outline-2 focus-visible:outline-primary',
              isOwner ? 'bg-primary text-primary-foreground shadow-xs' : 'bg-primary-tint/60 text-primary hover:bg-primary-tint'
            )}
          >
            <span className={cn('size-2 rounded-full', isOwner ? 'bg-primary-foreground' : 'bg-primary')} />
            영수 · 소유자
          </button>
          <button
            type="button"
            aria-pressed={!isOwner}
            onClick={() => setViewer('member')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold transition-all focus-visible:outline-2 focus-visible:outline-primary',
              !isOwner ? 'bg-primary text-primary-foreground shadow-xs' : 'bg-muted text-foreground hover:bg-accent'
            )}
          >
            <span className={cn('size-2 rounded-full', !isOwner ? 'bg-primary-foreground' : 'bg-brand-secondary')} />
            영숙 · 공동 관리
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border-strong bg-background px-2.5 py-1 font-semibold text-foreground">
            <span className="size-2 rounded-full bg-muted-foreground/60" />
            자녀 · 미참여
          </span>
        </div>
        <DemoHint label="시점 전환" />
      </div>

      <div className="space-y-2 border-t border-border/70 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Eye aria-hidden="true" className="size-3.5 text-positive" />
            <span>영수 급여·생활비 통장</span>
          </span>
          <Badge size="sm" variant="positive">
            공개 · 함께 관리
          </Badge>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-foreground">자녀 명의 통장·카드</span>
          <Badge size="sm" variant="wine">
            미참여 · 무료 관리
          </Badge>
        </div>
        {isOwner ? (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/45 px-2 py-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Lock aria-hidden="true" className="size-3.5 text-muted-foreground" />
              <span>개인 투자 계좌</span>
            </span>
            <Badge size="sm" variant="neutral">
              비공개 · 본인만 열람
            </Badge>
          </div>
        ) : null}
      </div>
    </div>
  );
};

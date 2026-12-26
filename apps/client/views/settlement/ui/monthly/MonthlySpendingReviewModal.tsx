'use client';

import { getKstDateParts } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Coins, Flame, Leaf, Loader2, Repeat2, Sparkles, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { buildMonthlySpendingReviewCards, type ReviewInsightCard } from '../../model/monthly-spending-review';

import { monthlyExpensesQueryOptions } from '@/features/ledger-expense';
import { formatWon } from '@/shared/lib';

const CARD_THEME: Record<
  ReviewInsightCard['id'],
  {
    icon: typeof Flame;
    surfaceClass: string;
    iconClass: string;
    badgeVariant: 'expense' | 'positive' | 'wine' | 'income' | 'warning';
    valueClass: string;
  }
> = {
  'peak-day': {
    icon: Flame,
    surfaceClass: 'border-expense/25 from-expense-tint/75 via-expense-tint/25 to-card',
    iconClass: 'bg-expense text-expense-foreground',
    badgeVariant: 'expense',
    valueClass: 'text-expense'
  },
  'no-spend': {
    icon: Leaf,
    surfaceClass: 'border-positive/25 from-positive-tint/75 via-positive-tint/25 to-card',
    iconClass: 'bg-positive text-positive-foreground',
    badgeVariant: 'positive',
    valueClass: 'text-positive'
  },
  'top-merchant': {
    icon: Repeat2,
    surfaceClass: 'border-primary/25 from-primary-tint/75 via-primary-tint/25 to-card',
    iconClass: 'bg-primary text-primary-foreground',
    badgeVariant: 'wine',
    valueClass: 'text-primary'
  },
  'largest-single': {
    icon: TrendingUp,
    surfaceClass: 'border-warning/30 from-warning-tint/65 via-warning-tint/20 to-card',
    iconClass: 'bg-warning text-warning-foreground',
    badgeVariant: 'warning',
    valueClass: 'text-foreground'
  },
  'weekday-pattern': {
    icon: CalendarDays,
    surfaceClass: 'border-income/25 from-income-tint/75 via-income-tint/25 to-card',
    iconClass: 'bg-income text-income-foreground',
    badgeVariant: 'income',
    valueClass: 'text-income'
  },
  'small-spends': {
    icon: Coins,
    surfaceClass: 'border-primary/25 from-primary-tint/70 via-primary-tint/20 to-card',
    iconClass: 'bg-primary text-primary-foreground',
    badgeVariant: 'wine',
    valueClass: 'text-primary'
  }
};

export const MonthlySpendingReviewModal = ({ ledgerId, periodMonth, referenceDay }: { ledgerId: string; periodMonth: PeriodMonthValue; referenceDay: number }) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLElement | null>>([]);

  const expensesQuery = useQuery({
    ...monthlyExpensesQueryOptions(ledgerId, periodMonth.year, periodMonth.month),
    enabled: open && Boolean(ledgerId)
  });

  const todayKst = getKstDateParts();
  const todayKey = `${todayKst.year}-${String(todayKst.month).padStart(2, '0')}-${String(todayKst.day).padStart(2, '0')}`;

  const cards = useMemo(() => {
    if (!expensesQuery.data) return [];
    return buildMonthlySpendingReviewCards({
      data: expensesQuery.data,
      year: periodMonth.year,
      month: periodMonth.month,
      todayKey,
      referenceDay
    });
  }, [expensesQuery.data, periodMonth.year, periodMonth.month, todayKey, referenceDay]);

  const safeIndex = cards.length > 0 ? Math.min(activeIndex, cards.length - 1) : 0;
  const isFirstCard = safeIndex <= 0;
  const isLastCard = safeIndex >= cards.length - 1;

  const scrollToCard = useCallback((index: number) => {
    const el = cardRefs.current[index];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    setActiveIndex(index);
  }, []);

  const handleScroll = useCallback(() => {
    const container = scrollerRef.current;
    if (!container || cards.length <= 1) return;
    const containerCenter = container.scrollLeft + container.clientWidth / 2;
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < cards.length; i += 1) {
      const el = cardRefs.current[i];
      if (!el) continue;
      const cardCenter = el.offsetLeft + el.offsetWidth / 2;
      const dist = Math.abs(containerCenter - cardCenter);
      if (dist < closestDistance) {
        closestDistance = dist;
        closestIndex = i;
      }
    }
    setActiveIndex(closestIndex);
  }, [cards.length]);

  const goToPrevCard = useCallback(() => {
    if (cards.length <= 1 || safeIndex <= 0) return;
    scrollToCard(safeIndex - 1);
  }, [cards.length, safeIndex, scrollToCard]);

  const goToNextCard = useCallback(() => {
    if (cards.length <= 1 || safeIndex >= cards.length - 1) return;
    scrollToCard(safeIndex + 1);
  }, [cards.length, safeIndex, scrollToCard]);

  useEffect(() => {
    if (!open || cards.length <= 1) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        goToPrevCard();
      } else if (event.key === 'ArrowRight') {
        goToNextCard();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, cards.length, goToPrevCard, goToNextCard]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setActiveIndex(0);
      if (scrollerRef.current) scrollerRef.current.scrollLeft = 0;
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => handleOpenChange(true)}
        className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-linear-to-r from-primary-tint/70 via-primary-tint/30 to-card px-4 py-3 text-left shadow-xs transition-all hover:border-primary/45 hover:shadow-sm active:scale-[0.995] focus-visible:outline-2 focus-visible:outline-primary"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
            <Sparkles aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-foreground">{periodMonth.month}월 소비 돌아보기</p>
            <p className="truncate text-xs text-muted-foreground">가장 많이 쓴 날 · 무지출 데이 · 자주 찾은 곳 요약</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-primary ring-1 ring-inset ring-primary/20 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
          <span>보기</span>
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </span>
      </button>

      <ResponsiveOverlay open={open} onOpenChange={handleOpenChange}>
        <ResponsiveOverlayContent size="lg">
          <ResponsiveOverlayHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <ResponsiveOverlayTitle>{periodMonth.month}월 소비 돌아보기</ResponsiveOverlayTitle>
              {cards.length > 0 ? (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground tabular-nums">
                  {safeIndex + 1} / {cards.length}
                </span>
              ) : null}
            </div>
            <ResponsiveOverlayDescription>확정된 소비성 지출(대납 회수 제외) 기준으로 정리한 소비 패턴이에요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>

          <ResponsiveOverlayBody>
            {expensesQuery.isPending ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />
              </div>
            ) : expensesQuery.isError ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center text-xs text-muted-foreground">
                <p>소비 데이터를 불러오지 못했어요.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void expensesQuery.refetch()}>
                  다시 불러오기
                </Button>
              </div>
            ) : cards.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">돌아볼 확정 소비성 지출 내역이 아직 없어요.</p>
            ) : (
              <div className="space-y-3">
                <div className="relative">
                  <div
                    ref={scrollerRef}
                    onScroll={handleScroll}
                    className={cn(
                      'flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&::-webkit-scrollbar]:h-0 [&::-webkit-scrollbar]:w-0',
                      cards.length > 1 && 'px-[6%] sm:px-[7%]'
                    )}
                  >
                  {cards.map((card, index) => {
                    const theme = CARD_THEME[card.id];
                    const Icon = theme.icon;
                    return (
                      <article
                        key={card.id}
                        ref={(el) => {
                          cardRefs.current[index] = el;
                        }}
                        className={cn(
                          'flex shrink-0 snap-center flex-col justify-between gap-5 rounded-2xl border bg-linear-to-br p-5 shadow-xs',
                          cards.length > 1 ? 'w-[88%] sm:w-[86%]' : 'w-full',
                          theme.surfaceClass
                        )}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <Badge size="md" variant={theme.badgeVariant}>
                              {card.badge}
                            </Badge>
                            <span className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-xl shadow-xs', theme.iconClass)}>
                              <Icon aria-hidden="true" className="size-4" />
                            </span>
                          </div>
                          <div className="space-y-1">
                            <p className={cn('text-3xl font-extrabold tracking-tight tabular-nums', theme.valueClass)}>{card.highlightValue}</p>
                            <h3 className="text-base font-bold text-foreground break-keep">{card.headline}</h3>
                            <p className="text-xs text-muted-foreground tabular-nums">{card.subtext}</p>
                          </div>
                        </div>

                        {card.id === 'peak-day' || card.id === 'small-spends' ? (
                          <ul className="divide-y divide-border/70 rounded-xl border border-border/80 bg-card/95 text-xs tabular-nums">
                            {card.items.map((item, idx) => (
                              <li key={`${item.label}-${idx}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                                <span className="truncate font-semibold text-foreground">{item.label}</span>
                                <span className="shrink-0 font-bold text-expense">{formatWon(item.amount)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : card.id === 'no-spend' ? (
                          <div className="space-y-3 rounded-xl border border-border/80 bg-card/95 p-3.5 text-xs tabular-nums">
                            <div className="grid grid-cols-7 gap-1 text-center">
                              {['일', '월', '화', '수', '목', '금', '토'].map((dow) => (
                                <span key={dow} className="pb-1 text-[10px] font-semibold text-muted-foreground">
                                  {dow}
                                </span>
                              ))}
                              {Array.from({ length: card.calendar.firstDayOfWeek }, (_, idx) => (
                                <span key={`blank-${idx}`} aria-hidden="true" />
                              ))}
                              {Array.from({ length: card.calendar.daysInMonth }, (_, idx) => {
                                const day = idx + 1;
                                const isFuture = day > card.calendar.elapsedDays;
                                const isNoSpend = !isFuture && card.calendar.noSpendDayNumbers.includes(day);
                                return (
                                  <span
                                    key={day}
                                    aria-label={`${day}일${isNoSpend ? ' 무지출' : ''}`}
                                    className={cn(
                                      'mx-auto flex size-6 items-center justify-center rounded-full text-[11px]',
                                      isNoSpend ? 'bg-positive font-bold text-positive-foreground shadow-2xs' : isFuture ? 'text-muted-foreground/35' : 'font-medium text-foreground/70'
                                    )}
                                  >
                                    {day}
                                  </span>
                                );
                              })}
                            </div>
                            <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[11px]">
                              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                                <span aria-hidden="true" className="inline-block size-2.5 rounded-full bg-positive" />
                                무지출일
                              </span>
                              <div className="flex items-center gap-3 font-semibold text-foreground">
                                {card.metrics.map((metric) => (
                                  <span key={metric.label}>
                                    <span className="font-normal text-muted-foreground">{metric.label}</span> {metric.value}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        ) : card.id === 'weekday-pattern' ? (
                          <div className="space-y-3 rounded-xl border border-border/80 bg-card/95 p-3.5 text-xs tabular-nums">
                            <div className="grid grid-cols-7 items-end gap-1.5 pt-2">
                              {card.dayBars.map((bar) => (
                                <div key={bar.dayLabel} className="flex flex-col items-center gap-1.5">
                                  <div className="flex h-16 w-full items-end justify-center">
                                    <div className={cn('w-full max-w-6 rounded-t-md transition-all', bar.isPeak ? 'bg-income' : 'bg-income/25')} style={{ height: `${Math.max(8, bar.pctOfMax)}%` }} />
                                  </div>
                                  <span className={cn('text-[11px]', bar.isPeak ? 'font-extrabold text-income' : 'font-medium text-muted-foreground')}>{bar.dayLabel}</span>
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center justify-between border-t border-border/70 pt-2 text-[11px] font-semibold text-muted-foreground">
                              <span>평일 {card.weekdayPct}%</span>
                              <span>주말 {card.weekendPct}%</span>
                            </div>
                          </div>
                        ) : (
                          <dl className="grid grid-cols-2 divide-x divide-border/70 rounded-xl border border-border/80 bg-card/95 py-3 text-center tabular-nums">
                            {card.metrics.map((metric) => (
                              <div key={metric.label} className="px-3">
                                <dt className="text-[11px] font-medium text-muted-foreground">{metric.label}</dt>
                                <dd className="mt-0.5 truncate text-sm font-extrabold text-foreground">{metric.value}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </article>
                    );
                  })}
                  </div>

                  {cards.length > 1 ? (
                    <>
                      <button
                        type="button"
                        aria-label="이전 카드"
                        disabled={isFirstCard}
                        onClick={goToPrevCard}
                        className="group absolute inset-y-0 left-0 hidden w-[8%] min-w-10 cursor-pointer items-center justify-start bg-linear-to-r from-card/90 via-card/45 to-transparent text-foreground/70 transition-colors hover:from-card hover:via-card/65 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:pointer-events-none disabled:cursor-default disabled:opacity-25 sm:flex"
                      >
                        <ChevronLeft aria-hidden="true" className="-ml-1.5 size-7 transition-transform group-hover:scale-110" strokeWidth={2.25} />
                      </button>
                      <button
                        type="button"
                        aria-label="다음 카드"
                        disabled={isLastCard}
                        onClick={goToNextCard}
                        className="group absolute inset-y-0 right-0 hidden w-[8%] min-w-10 cursor-pointer items-center justify-end bg-linear-to-l from-card/90 via-card/45 to-transparent text-foreground/70 transition-colors hover:from-card hover:via-card/65 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:pointer-events-none disabled:cursor-default disabled:opacity-25 sm:flex"
                      >
                        <ChevronRight aria-hidden="true" className="-mr-1.5 size-7 transition-transform group-hover:scale-110" strokeWidth={2.25} />
                      </button>
                    </>
                  ) : null}
                </div>

                {cards.length > 1 ? (
                  <div className="flex items-center justify-center gap-1.5 pt-0.5" role="tablist" aria-label="소비 인사이트 카드 목록">
                    {cards.map((card, index) => {
                      const isCurrent = index === safeIndex;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          aria-label={`${index + 1}번째 카드: ${card.badge}`}
                          onClick={() => scrollToCard(index)}
                          className={cn('h-2 cursor-pointer rounded-full transition-all', isCurrent ? 'w-5 bg-primary' : 'w-2 bg-border-strong hover:bg-muted-foreground')}
                        />
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )}
          </ResponsiveOverlayBody>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </>
  );
};

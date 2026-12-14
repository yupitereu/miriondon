'use client';

import { cn } from '@repo/ui-core';
import { useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

import { useAnnualChartTooltip } from './useAnnualChartTooltip';

import { formatWon } from '@/shared/lib';

export type AnnualChartPoint = {
  month: number;
  first: number | null;
  second?: number | null;
  third?: number | null;
  description: string;
  status?: string;
};

const compactChartWon = (amount: number) => (Math.abs(amount) >= 10_000 ? `${Math.round(amount / 10_000).toLocaleString('ko-KR')}만` : formatWon(amount));

/**
 * 12개월 추이(수입·지출·예산)를 SVG 꺾은선으로 렌더링하고 포인터·키보드 탐색 툴팁을 제공한다.
 */
export const AnnualChart = ({
  points,
  firstLabel,
  secondLabel,
  thirdLabel,
  showYAxis = false
}: {
  points: AnnualChartPoint[];
  firstLabel: string;
  secondLabel?: string;
  thirdLabel?: string;
  showYAxis?: boolean;
}) => {
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const activeIndex = hoveredMonth ?? selectedMonth;
  const activePoint = activeIndex === null ? null : points[activeIndex];
  const hasTooltipValue = activePoint !== null && activePoint !== undefined && [activePoint.first, activePoint.second, activePoint.third].some((value) => value !== null && value !== undefined);
  const { wrapperRef, viewportRef, chartRef, tooltipRef } = useAnnualChartTooltip(activeIndex, points.length);
  const values = points.flatMap((point) => [point.first, point.second, point.third]).filter((value): value is number => typeof value === 'number');
  // 데이터가 없거나 모두 0원인 경우에도 0~100만원 기본 눈금으로 빈 차트 축이 무너지지 않게 유지한다.
  const positiveMax = Math.max(0, ...values.filter((value) => value > 0));
  const targetStep = Math.max(1, positiveMax || 1_000_000) / 4;
  const stepMagnitude = 10 ** Math.floor(Math.log10(targetStep));
  const normalizedStep = targetStep / stepMagnitude;
  const stepFactor = [1, 2, 2.5, 5, 10].find((factor) => factor >= normalizedStep) ?? 10;
  const axisStep = stepFactor * stepMagnitude;
  const axisMax = Math.ceil(Math.max(positiveMax, 1_000_000) / axisStep) * axisStep;
  const axisTicks = Array.from({ length: 5 }, (_, index) => axisMax * (1 - index / 4));
  const baseline = 150;
  const yForAmount = (amount: number) => baseline - (amount / axisMax) * 140;

  const linePath = (valueAt: (point: AnnualChartPoint) => number | null | undefined) => {
    let path = '';
    let isNewSegment = true;

    points.forEach((point, index) => {
      const amount = valueAt(point);
      if (amount === null || amount === undefined) {
        isNewSegment = true;
        return;
      }

      const x = 50 + index * 100;
      const y = yForAmount(amount);
      path += `${isNewSegment ? 'M' : 'L'}${x} ${y} `;
      isNewSegment = false;
    });

    return path.trim();
  };

  const monthAt = (event: PointerEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const axisWidth = showYAxis ? 48 : 0;
    const plotWidth = Math.max(1, bounds.width - axisWidth);
    return Math.max(0, Math.min(points.length - 1, Math.floor(((event.clientX - bounds.left - axisWidth) / plotWidth) * points.length)));
  };

  const onChartKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = selectedMonth ?? 0;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? Math.min(points.length - 1, current + 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? Math.max(0, current - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? points.length - 1
              : null;
    if (next !== null) {
      event.preventDefault();
      setHoveredMonth(null);
      setSelectedMonth(next);
      const chart = event.currentTarget;
      const viewport = chart.parentElement?.parentElement;
      if (viewport && viewport.scrollWidth > viewport.clientWidth) {
        const chartBounds = chart.getBoundingClientRect();
        const viewportBounds = viewport.getBoundingClientRect();
        const monthCenter = chartBounds.left + ((next + 0.5) / points.length) * chartBounds.width;
        if (monthCenter < viewportBounds.left || monthCenter > viewportBounds.right) {
          viewport.scrollLeft += monthCenter - (viewportBounds.left + viewportBounds.width / 2);
        }
      }
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" viewBox="0 0 20 8" className="h-2 w-5">
            <path d="M1 4h18" stroke={secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))'} strokeWidth="2" />
            <circle cx="10" cy="4" r="2.5" fill={secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))'} />
          </svg>
          {firstLabel}
        </span>
        {secondLabel ? (
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 20 8" className="h-2 w-5">
              <path d="M1 4h18" stroke="hsl(var(--expense))" strokeWidth="2" />
              <circle cx="10" cy="4" r="2.5" fill="hsl(var(--expense))" />
            </svg>
            {secondLabel}
          </span>
        ) : null}
        {thirdLabel ? (
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 20 8" className="h-2 w-5">
              <path d="M1 4h18" stroke="hsl(var(--primary))" strokeWidth="2" />
              <circle cx="10" cy="4" r="2.5" fill="hsl(var(--primary))" />
            </svg>
            {thirdLabel}
          </span>
        ) : null}
      </div>
      {values.length === 0 ? <p className="mb-2 text-right text-xs text-muted-foreground">표시할 금액이 없어요</p> : null}
      <div ref={wrapperRef} className="relative">
        <div ref={viewportRef} className="max-w-full overflow-x-auto overscroll-x-contain">
          <div>
            <div
              ref={chartRef}
              role="slider"
              tabIndex={0}
              aria-label={`${firstLabel}${secondLabel ? ` · ${secondLabel}` : ''}${thirdLabel ? ` · ${thirdLabel}` : ''} 월별 금액${showYAxis ? ', 축 단위 만원' : ''}, 방향키로 월 선택`}
              aria-valuemin={1}
              aria-valuemax={12}
              aria-valuenow={(activeIndex ?? 0) + 1}
              aria-valuetext={points[activeIndex ?? 0]?.description}
              className="relative flex h-44 rounded-sm pt-4 pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              onPointerMove={(event) => {
                if (event.pointerType === 'mouse') setHoveredMonth(monthAt(event));
              }}
              onPointerLeave={() => setHoveredMonth(null)}
              onClick={(event) => setSelectedMonth(monthAt(event))}
              onFocus={() => setSelectedMonth((previous) => previous ?? 0)}
              onBlur={() => setSelectedMonth(null)}
              onKeyDown={onChartKeyDown}
            >
              {showYAxis ? (
                <div aria-hidden="true" className="relative w-12 shrink-0 text-right text-[10px] leading-none text-muted-foreground tabular-nums">
                  {axisTicks.map((tick, index) => (
                    <span key={index} className="absolute right-1 -translate-y-1/2 whitespace-nowrap" style={{ top: `${((10 + index * 35) / 160) * 100}%` }}>
                      {tick === 0 ? '0원' : `${tick / 10_000}만`}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="relative min-w-0 flex-1">
                <svg aria-hidden="true" viewBox="0 0 1200 160" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                  {showYAxis ? (
                    axisTicks.map((tick, index) => {
                      const y = 10 + index * 35;
                      return <line key={tick} x1="0" y1={y} x2="1200" y2={y} stroke={index === axisTicks.length - 1 ? 'hsl(var(--border-strong))' : 'hsl(var(--border))'} strokeWidth="1" />;
                    })
                  ) : (
                    <line x1="0" y1={baseline} x2="1200" y2={baseline} stroke="hsl(var(--border-strong))" strokeWidth="1" />
                  )}
                  {showYAxis ? <line x1="0" y1="10" x2="0" y2={baseline} stroke="hsl(var(--border-strong))" strokeWidth="1" /> : null}
                  <path
                    d={linePath((point) => point.first)}
                    fill="none"
                    stroke={secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))'}
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {secondLabel ? (
                    <path
                      d={linePath((point) => point.second)}
                      fill="none"
                      stroke="hsl(var(--expense))"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                  {thirdLabel ? (
                    <path
                      d={linePath((point) => point.third)}
                      fill="none"
                      stroke="hsl(var(--primary))"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                </svg>
                {points.map((point, index) => {
                  const leftPct = ((50 + index * 100) / 1200) * 100;
                  return [
                    { value: point.first, color: secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))' },
                    ...(secondLabel ? [{ value: point.second, color: 'hsl(var(--expense))' }] : []),
                    ...(thirdLabel ? [{ value: point.third, color: 'hsl(var(--primary))' }] : [])
                  ].map(({ value, color }, seriesIndex) =>
                    value === null || value === undefined ? null : (
                      <span
                        key={`${point.month}-${seriesIndex}`}
                        aria-hidden="true"
                        className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-card"
                        style={{
                          left: `${leftPct}%`,
                          top: `${(yForAmount(value) / 160) * 100}%`,
                          borderColor: color
                        }}
                      />
                    )
                  );
                })}
                {(() => {
                  const getExtrema = (getter: (point: AnnualChartPoint) => number | null | undefined, toneClass: string, seriesKey: string) => {
                    const valid = points
                      .map((pt, index) => ({ index, value: getter(pt) }))
                      .filter((entry): entry is { index: number; value: number } => entry.value !== null && entry.value !== undefined);
                    if (valid.length === 0) return [];
                    const maxItem = valid.reduce((best, item) => (item.value > best.value ? item : best), valid[0]!);
                    const minItem = valid.reduce((best, item) => (item.value < best.value ? item : best), valid[0]!);
                    const labels: Array<{ key: string; index: number; value: number; position: 'top' | 'bottom'; toneClass: string }> = [
                      { key: `${seriesKey}-max`, ...maxItem, position: 'top', toneClass }
                    ];
                    if (minItem.index !== maxItem.index) {
                      labels.push({ key: `${seriesKey}-min`, ...minItem, position: 'bottom', toneClass });
                    }
                    return labels;
                  };

                  const extremaLabels = [
                    ...getExtrema((point) => point.first, secondLabel ? 'text-income' : 'text-primary', 'first'),
                    ...(secondLabel ? getExtrema((point) => point.second, 'text-expense', 'second') : []),
                    ...(thirdLabel ? getExtrema((point) => point.third, 'text-primary', 'third') : [])
                  ];

                  return extremaLabels.map((item) => {
                    const leftPct = ((50 + item.index * 100) / 1200) * 100;
                    const topPct = (yForAmount(item.value) / 160) * 100;
                    const alignClass = leftPct > 88 ? '-translate-x-full' : leftPct < 12 ? 'translate-x-0' : '-translate-x-1/2';
                    return (
                      <span
                        key={item.key}
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute rounded bg-card/85 px-1 text-[10px] leading-tight font-bold whitespace-nowrap tabular-nums',
                          alignClass,
                          item.position === 'top' ? '-mt-1.5 -translate-y-full' : 'mt-1.5',
                          item.toneClass
                        )}
                        style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                      >
                        {compactChartWon(item.value)}
                      </span>
                    );
                  });
                })()}
              </div>
            </div>
            <div className="flex">
              {showYAxis ? <span aria-hidden="true" className="w-12 shrink-0" /> : null}
              <div aria-hidden="true" className="mt-2 grid min-w-0 flex-1 grid-cols-12 gap-1 text-center text-[10px] text-muted-foreground tabular-nums sm:gap-2 sm:text-xs">
                {points.map((point) => (
                  <span key={point.month} className="whitespace-nowrap">
                    {point.month}
                    <span className="hidden sm:inline">월</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        {activePoint && (hasTooltipValue || activePoint.status) ? (
          <div
            ref={tooltipRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-1 z-20 max-w-52 rounded-md border border-border-strong bg-surface-elevated px-3 py-2 text-xs text-foreground shadow-md"
            style={{ visibility: 'hidden' }}
          >
            <p className="mb-1 font-bold">{activePoint.month}월</p>
            {activePoint.first !== null && activePoint.first !== undefined ? (
              <p>
                {firstLabel} <strong className="tabular-nums">{formatWon(activePoint.first)}</strong>
              </p>
            ) : null}
            {secondLabel && activePoint.second !== null && activePoint.second !== undefined ? (
              <p>
                {secondLabel} <strong className="tabular-nums">{formatWon(activePoint.second)}</strong>
              </p>
            ) : null}
            {thirdLabel && activePoint.third !== null && activePoint.third !== undefined ? (
              <p>
                {thirdLabel} <strong className="tabular-nums">{formatWon(activePoint.third)}</strong>
              </p>
            ) : null}
            {activePoint.status ? <p className="mt-1 text-muted-foreground">{activePoint.status}</p> : null}
          </div>
        ) : null}
      </div>
      <ul className="sr-only">
        {points.map((point) => (
          <li key={point.month}>{point.description}</li>
        ))}
      </ul>
    </div>
  );
};

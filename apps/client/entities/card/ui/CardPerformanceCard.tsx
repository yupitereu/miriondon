'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Badge, Button, NoticeBox, cn } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import type { CardPerformanceItem, CardPerformanceRuleProgress, CardTierItem } from '../model/types';

import { CardBenefitGuide } from './CardBenefitGuide';
import { MiniCardPlate, resolvePlateStyle } from './MiniCardPlate';

import { formatWon } from '@/shared/lib';

const getCardStatusSummary = (totalAmount: number, tiers: CardTierItem[], rollingAverageMonths?: 3 | 6): { text: string; tone: 'neutral' | 'positive' } => {
  if (tiers.length === 0) {
    return { text: '확인된 실적 단계가 없어요.', tone: 'neutral' };
  }

  const achieved = tiers.filter((tier) => totalAmount >= tier.threshold);
  const nextTier = tiers.find((tier) => totalAmount < tier.threshold);

  const formatRemaining = (diff: number) => {
    if (rollingAverageMonths) {
      return `합산 ${formatWon(diff * rollingAverageMonths)} 남음`;
    }
    return `${formatWon(diff)} 남음`;
  };

  if (achieved.length === 0 && nextTier) {
    return { text: `${nextTier.step}단계까지 ${formatRemaining(nextTier.threshold - totalAmount)}`, tone: 'neutral' };
  }
  if (achieved.length === tiers.length) {
    return { text: '목표 달성', tone: 'positive' };
  }
  const latest = achieved[achieved.length - 1];
  return nextTier && latest ? { text: `${latest.step}단계 달성 · 다음 ${formatRemaining(nextTier.threshold - totalAmount)}`, tone: 'positive' } : { text: '일부 단계 달성', tone: 'positive' };
};

const getAppliedTier = (rule: CardPerformanceRuleProgress, needsReview: boolean): CardTierItem | undefined => {
  const amount = rule.applied?.amount ?? null;
  return amount === null || needsReview ? undefined : rule.tiers.findLast((tier) => amount >= tier.threshold);
};

type CardPerformanceCardProps = {
  card: CardPerformanceItem;
  paymentSummary?: ReactNode;
  benefitSummary?: ReactNode;
  benefitDetails?: ReactNode;
  performanceDetails?: ReactNode;
  stateLabel?: string;
  performanceHeaderAction?: ReactNode;
  period?: { month: number; previousMonth: number; previousAmount: number | null };
  onEditCard?: () => void;
};

export const CardPerformanceCard = ({ card, paymentSummary, benefitSummary, benefitDetails, performanceDetails, stateLabel, performanceHeaderAction, period, onEditCard }: CardPerformanceCardProps) => {
  const { totalAmount } = card;

  const resolvedRules: CardPerformanceRuleProgress[] =
    card.rules && card.rules.length > 0
      ? card.rules
      : [
          {
            id: `${card.id}-default-rule`,
            title: period ? `${period.month}월 월간 실적` : '이용 실적',
            applied: period
              ? {
                  title: `${period.month}월 적용 혜택`,
                  basisLabel: `${period.previousMonth}월 인정 실적`,
                  amount: period.previousAmount
                }
              : undefined,
            currentAmount: totalAmount,
            tiers: card.tiers
          }
        ];

  const [benefitOpen, setBenefitOpen] = useState(false);
  const hasSheetTrigger = Boolean(period || card.rules?.length);
  const appliedRules = resolvedRules.filter((rule) => !rule.isNoCondition && Boolean(rule.applied));
  const isAllNoCondition = resolvedRules.length > 0 && resolvedRules.every((rule) => rule.isNoCondition);
  const formatRuleKindLabel = (title: string) => title.replace(/^\d+월\s+/, '');
  const currentMonthAppliedBenefits = appliedRules.map((rule) => {
    const appliedAmount = rule.applied?.amount ?? null;
    const tier = getAppliedTier(rule, Boolean(card.needsReview));
    const benefits = !card.needsReview && tier?.benefits.length ? tier.benefits : [];
    const fallback = card.needsReview
      ? '카드 조건을 확인한 뒤 적용 혜택을 안내할 수 있어요.'
      : appliedAmount === null
        ? '적용 기준 실적을 확인하지 못해 혜택을 계산할 수 없어요.'
        : tier
          ? '해당 실적 단계의 혜택 설명이 등록되지 않았어요.'
          : '인정 실적이 첫 단계 기준에 미달해요.';

    return { rule, appliedAmount, tier, benefits, fallback };
  });
  const performanceSectionTitle = period ? `${period.month}월 실적 현황` : '실적 현황';
  const issuerPlate = card.issuer || card.last4 ? resolvePlateStyle(card.issuer ?? card.name, card.plateColor) : null;
  const isLightPlate = Boolean(issuerPlate?.isLight);
  const progressFillClass = issuerPlate ? cn('bg-linear-to-r', issuerPlate.gradientClass) : 'bg-primary';

  return (
    <div
      className={cn(
        'group relative flex flex-col gap-3.5 overflow-hidden rounded-xl border border-border/90 bg-card p-4 shadow-2xs transition-all',
        hasSheetTrigger && 'hover:border-primary/40 hover:shadow-sm'
      )}
    >
      {issuerPlate ? (
        <>
          <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-linear-to-r', issuerPlate.gradientClass)} />
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-x-0 top-0.5 h-24 bg-linear-to-br opacity-[0.08] [mask-image:linear-gradient(to_bottom,black_0%,transparent_100%)]',
              issuerPlate.gradientClass
            )}
          />
        </>
      ) : null}
      {hasSheetTrigger ? (
        <>
          <button
            type="button"
            aria-label={`${card.name} 카드 혜택 보기`}
            onClick={() => setBenefitOpen(true)}
            className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          />
          <ResponsiveOverlay open={benefitOpen} onOpenChange={setBenefitOpen}>
            <ResponsiveOverlayContent size="xl" {...(!card.meta ? { 'aria-describedby': undefined } : {})}>
              <ResponsiveOverlayHeader>
                <div className="flex items-center gap-3">
                  {card.issuer || card.last4 ? (
                    <MiniCardPlate
                      issuer={card.issuer ?? card.name}
                      last4={card.last4}
                      kind={card.kind}
                      color={card.plateColor}
                      orientation={card.plateOrientation ?? 'vertical'}
                      label={card.plateLabel}
                      size="sm"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1 space-y-0.5 pr-14">
                    <ResponsiveOverlayTitle className="flex min-w-0 items-baseline gap-0.5">
                      <span className="min-w-0 truncate">{card.name}</span>
                      {card.last4 ? <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">({card.last4})</span> : null}
                    </ResponsiveOverlayTitle>
                    {card.meta ? <ResponsiveOverlayDescription className="truncate">{card.meta}</ResponsiveOverlayDescription> : null}
                  </div>
                </div>
              </ResponsiveOverlayHeader>
              <ResponsiveOverlayBody sheetClassName="max-h-[70dvh] gap-5 pb-1" dialogClassName="gap-5">
                {card.needsReview ? (
                  <NoticeBox variant="warning">
                    <div className="flex flex-col gap-2">
                      <div className="space-y-1">
                        <p className="font-semibold">실적·혜택 조건 설정이 끝나지 않아 실적을 계산할 수 없어요.</p>
                        <p className="text-xs leading-relaxed opacity-90 break-keep">
                          설정 &gt; 카드 관리에서 이 카드의 <strong>실적 기간·단계</strong> 또는 <strong>연간 실적 기준일(발급일)</strong>을 입력하면 자동 산정돼요.
                        </p>
                      </div>
                      {onEditCard ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-fit bg-card"
                          onClick={() => {
                            setBenefitOpen(false);
                            onEditCard();
                          }}
                        >
                          카드 설정하기
                        </Button>
                      ) : (
                        <Button asChild type="button" variant="outline" size="sm" className="w-fit bg-card">
                          <Link href="/settings/cards" onClick={() => setBenefitOpen(false)}>
                            카드 설정하러 가기
                          </Link>
                        </Button>
                      )}
                    </div>
                  </NoticeBox>
                ) : null}
                {currentMonthAppliedBenefits.length ? (
                  <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-bold text-foreground">{period ? `${period.month}월 적용 혜택` : '이번 달 적용 혜택'}</h3>
                    <div className="flex flex-col gap-2.5">
                      {currentMonthAppliedBenefits.map(({ rule, appliedAmount, tier, benefits, fallback }) => (
                        <div key={rule.id} className="overflow-hidden rounded-xl border border-border bg-card">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-3.5 py-2.5">
                            <div className="flex min-w-0 items-center gap-2">
                              <p className="truncate text-xs font-bold text-foreground sm:text-[13px]">{formatRuleKindLabel(rule.title)}</p>
                              {card.needsReview ? (
                                <Badge size="sm" variant="warning" className="shrink-0">
                                  조건 확인 필요
                                </Badge>
                              ) : appliedAmount === null ? (
                                <Badge size="sm" variant="warning" className="shrink-0">
                                  실적 확인 필요
                                </Badge>
                              ) : tier ? (
                                <Badge size="sm" variant="positive" className="shrink-0">
                                  {tier.step}단계 적용 중
                                </Badge>
                              ) : (
                                <Badge size="sm" variant="neutral" className="shrink-0">
                                  실적 미달
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs font-medium text-muted-foreground tabular-nums">
                              {rule.applied?.basisLabel ?? '인정 실적'}{' '}
                              <span className="font-bold text-foreground">{appliedAmount === null ? '확인 필요' : formatWon(appliedAmount)}</span>
                            </p>
                          </div>
                          {benefits.length > 0 ? (
                            <ul className="divide-y divide-border/60 px-3.5 py-1">
                              {benefits.map((benefit, idx) => (
                                <li key={`${benefit.name}-${idx}`} className="flex items-start justify-between gap-3 py-2.5">
                                  <span className="min-w-0 flex-1 text-[13px] leading-snug font-medium text-foreground break-keep">{benefit.name}</span>
                                  {benefit.limit ? (
                                    <Badge size="sm" variant="wine" className="mt-0.5 shrink-0 tabular-nums">
                                      {benefit.limit}
                                    </Badge>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="px-3.5 py-3 text-xs leading-relaxed text-muted-foreground break-keep">{fallback}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
                {benefitDetails}
                {performanceDetails}
                <CardBenefitGuide guide={card.benefitGuide} benefitDescription={card.benefitDescription} officialUrl={card.officialUrl} />
              </ResponsiveOverlayBody>
              {onEditCard ? (
                <ResponsiveOverlayFooter>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    className="w-full sm:w-auto"
                    onClick={() => {
                      setBenefitOpen(false);
                      onEditCard();
                    }}
                  >
                    정보 수정
                  </Button>
                </ResponsiveOverlayFooter>
              ) : null}
            </ResponsiveOverlayContent>
          </ResponsiveOverlay>
        </>
      ) : null}

      {stateLabel ? <span className="w-fit rounded bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{stateLabel}</span> : null}

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {card.issuer || card.last4 ? (
            <MiniCardPlate
              issuer={card.issuer ?? card.name}
              last4={card.last4}
              kind={card.kind}
              color={card.plateColor}
              orientation={card.plateOrientation ?? 'vertical'}
              label={card.plateLabel}
              size="md"
            />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h3 className="flex min-w-0 flex-wrap items-baseline gap-x-0.5 text-sm font-bold leading-snug text-foreground break-keep sm:text-base">
              <span>{card.name}</span>
              {card.last4 ? <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">({card.last4})</span> : null}
            </h3>
            <p className={cn('text-xs break-keep', card.needsReview && !hasSheetTrigger ? 'font-medium text-warning' : 'text-muted-foreground')}>{card.meta}</p>
          </div>
        </div>
        {hasSheetTrigger ? (
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-background/80 text-muted-foreground ring-1 ring-inset ring-border/80 transition-colors group-hover:bg-primary group-hover:text-primary-foreground group-hover:ring-primary">
            <ChevronRight aria-hidden="true" className="size-4" />
          </span>
        ) : totalAmount !== null ? (
          <span className="shrink-0 text-xl font-extrabold tracking-tight text-foreground tabular-nums">{formatWon(totalAmount)}</span>
        ) : null}
      </div>

      {paymentSummary ? <div className="relative z-20">{paymentSummary}</div> : null}

      {hasSheetTrigger && (appliedRules.length > 0 || isAllNoCondition || Boolean(benefitSummary)) ? (
        <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
          {appliedRules.length > 0 || isAllNoCondition ? (
            <>
              <p className="text-xs font-bold text-foreground">{appliedRules[0]?.applied?.title ?? (period ? `${period.month}월 적용 혜택` : '적용 혜택')}</p>
              {isAllNoCondition ? (
                <p className="text-xs text-muted-foreground">실적 조건 없음</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {appliedRules.map((rule) => {
                    const appliedAmount = rule.applied?.amount ?? null;
                    const appliedTier = getAppliedTier(rule, Boolean(card.needsReview));
                    return (
                      <div key={rule.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-muted-foreground tabular-nums">
                          {rule.applied?.basisLabel ? `${rule.applied.basisLabel}${appliedAmount !== null ? ` ${formatWon(appliedAmount)}` : ''}` : `${formatRuleKindLabel(rule.title)} 기준`}
                        </span>
                        {card.needsReview ? (
                          <Badge variant="warning" className="whitespace-nowrap">
                            조건 확인 필요
                          </Badge>
                        ) : appliedAmount === null ? (
                          <Badge variant="warning" className="whitespace-nowrap">
                            실적 확인 필요
                          </Badge>
                        ) : appliedTier ? (
                          <Badge variant="positive" className="whitespace-nowrap">
                            {appliedTier.step}단계 적용 중
                          </Badge>
                        ) : (
                          <Badge variant="neutral" className="whitespace-nowrap">
                            실적 미달
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}
          {benefitSummary ? <div className={cn((appliedRules.length > 0 || isAllNoCondition) && 'border-t border-dashed border-border pt-2')}>{benefitSummary}</div> : null}
        </div>
      ) : null}

      {!isAllNoCondition ? (
        <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
          <div className="flex items-center gap-2">
            <p className="text-xs font-bold text-foreground">{performanceSectionTitle}</p>
            {performanceHeaderAction}
          </div>
          <div className="divide-y divide-border/60">
            {resolvedRules
              .filter((rule) => !rule.isNoCondition)
              .map((rule) => {
                const status = rule.currentAmount === null ? null : getCardStatusSummary(rule.currentAmount, rule.tiers, rule.rollingAverageMonths);

                return (
                <div key={rule.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="text-xs font-semibold text-muted-foreground">{formatRuleKindLabel(rule.title)}</span>
                    {rule.periodCaption ? <span className="text-[11px] text-muted-foreground tabular-nums">{rule.periodCaption}</span> : null}
                  </div>

                  {rule.currentAmount === null ? (
                    <p className={cn('text-xs font-medium break-keep', card.needsReview ? 'text-warning' : 'text-muted-foreground')}>
                      {card.needsReview ? '카드 설정에서 실적 조건을 입력해 주세요.' : '실적이 아직 집계되지 않았어요.'}
                    </p>
                  ) : hasSheetTrigger ? (
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className="text-lg font-extrabold tracking-tight text-foreground tabular-nums">{formatWon(rule.currentAmount)}</span>
                      {card.needsReview && rule.tiers.length === 0 ? (
                        <span className="text-xs font-medium text-warning break-keep">카드 설정에서 실적 조건을 입력해 주세요.</span>
                      ) : status ? (
                        <span className={cn('text-xs font-semibold tabular-nums break-keep', status.tone === 'positive' ? 'text-positive' : 'text-muted-foreground')}>{status.text}</span>
                      ) : null}
                    </div>
                  ) : card.needsReview && rule.tiers.length === 0 ? (
                    <p className="text-xs font-medium text-warning break-keep">카드 설정에서 실적 조건을 입력해 주세요.</p>
                  ) : status ? (
                    <p className={cn('text-xs font-semibold tabular-nums break-keep', status.tone === 'positive' ? 'text-positive' : 'text-muted-foreground')}>{status.text}</p>
                  ) : null}

                  {rule.currentAmount !== null && rule.tiers.length > 0 ? (
                    <div className="flex flex-col gap-1.5 pt-0.5">
                      <div className="relative flex h-progress-track w-full items-center">
                        {rule.tiers.map((tier, index) => {
                          const prevThreshold = index === 0 ? 0 : (rule.tiers[index - 1]?.threshold ?? 0);
                          const span = Math.max(1, tier.threshold - prevThreshold);
                          const progressPct = Math.min(100, Math.max(0, (((rule.currentAmount ?? 0) - prevThreshold) / span) * 100));
                          const achieved = (rule.currentAmount ?? 0) >= tier.threshold;
                          const isFirst = index === 0;
                          const isLast = index === rule.tiers.length - 1;

                          return (
                            <div key={tier.step} className="relative flex-1">
                              <div className={cn('h-progress-track w-full overflow-hidden bg-muted', isFirst && 'rounded-l-full', isLast && 'rounded-r-full')}>
                                <div
                                  className={cn(
                                    'relative h-full overflow-hidden transition-all',
                                    progressFillClass,
                                    isLightPlate && 'shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)]'
                                  )}
                                  style={{ width: `${progressPct}%` }}
                                >
                                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-white/40 to-transparent" />
                                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/15 to-transparent" />
                                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-r from-transparent via-white/15 to-white/25" />
                                </div>
                              </div>
                              <span
                                aria-hidden
                                className={cn(
                                  'absolute right-0 top-1/2 z-10 size-2.5 -translate-y-1/2 translate-x-1/2 rounded-full ring-2 ring-card',
                                  achieved
                                    ? cn(progressFillClass, isLightPlate && 'shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)]')
                                    : 'border border-border-strong bg-card'
                                )}
                              />
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex w-full">
                        {rule.tiers.map((tier) => {
                          const achieved = (rule.currentAmount ?? 0) >= tier.threshold;
                          return (
                            <div key={tier.step} className="flex flex-1 flex-col items-end text-right">
                              <span className={cn('text-[11px] font-semibold leading-tight break-keep', achieved ? 'text-positive' : 'text-muted-foreground')}>{tier.step}단계</span>
                              <span className={cn('text-[11px] leading-tight tabular-nums break-keep', achieved ? 'font-semibold text-positive' : 'text-muted-foreground')}>
                                {rule.rollingAverageMonths ? `월평균 ${formatWon(tier.threshold)}` : formatWon(tier.threshold)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};

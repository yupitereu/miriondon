import { Badge, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, SheetTrigger, cn } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { CardBenefitGuide, type CardBenefitGuideItem } from '@/shared/CardBenefitGuide';
import { MiniCardPlate } from '@/shared/MiniCardPlate';
import { formatWon } from '@/shared/design-format';

export type CardTierItem = {
  step: number;
  threshold: number;
  benefits: { name: string; limit: string }[];
};

export type CardPerformanceRuleProgress = {
  id: string;
  /** 실적 블록 제목 (예: '11월 월간 실적', '연간 실적', '직전 3개월 월평균') */
  title: string;
  /** 기간 보조 라벨 (예: '전월 1일~말일', '2026.03.15~2027.03.15', '9~11월 기준') */
  periodCaption?: string;
  /** 실적 조건 없음 여부 */
  isNoCondition?: boolean;
  /** 현재 적용 중인 혜택 단계 정보 */
  applied?: {
    title: string;
    basisLabel: string;
    amount: number | null;
    amountNote?: string;
  };
  /** 현재 실적 금액 (월평균이면 월평균 금액, 합산/전월/연간이면 누적 금액) */
  currentAmount: number | null;
  /** 월평균일 때 남은 금액을 합산 기준으로 환산하기 위한 개월 수 */
  rollingAverageMonths?: 3 | 6;
  /** 실적 단계 */
  tiers: CardTierItem[];
};

export type CardPerformanceItem = {
  id: string;
  name: string;
  issuer?: string;
  last4?: string;
  kind?: 'credit' | 'debit';
  totalAmount: number | null;
  meta: ReactNode;
  needsReview?: boolean;
  tiers: CardTierItem[];
  rules?: CardPerformanceRuleProgress[];
  benefitGuide?: CardBenefitGuideItem[];
  officialUrl?: string;
};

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

type CardPerformanceCardProps = {
  card: CardPerformanceItem;
  paymentSummary?: ReactNode;
  stateLabel?: string;
  period?: { month: number; previousMonth: number; previousAmount: number | null };
};

export const CardPerformanceCard = ({ card, paymentSummary, stateLabel, period }: CardPerformanceCardProps) => {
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

  const hasSheetTrigger = Boolean(period || card.rules?.length);
  const appliedRules = resolvedRules.filter((rule) => !rule.isNoCondition && Boolean(rule.applied));
  const isAllNoCondition = resolvedRules.every((rule) => rule.isNoCondition);
  const formatRuleKindLabel = (title: string) => title.replace(/^\d+월\s+/, '');
  const performanceSectionTitle = period ? `${period.month}월 실적 현황` : '실적 현황';

  return (
    <div className={cn('relative flex flex-col gap-3 rounded-xl border border-border-strong bg-background p-4 transition-colors', hasSheetTrigger && 'hover:border-primary/45')}>
      {hasSheetTrigger ? (
        <Sheet>
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label={`${card.name} 카드 혜택 보기`}
              className="absolute inset-0 z-10 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
          </SheetTrigger>
          <SheetContent side="bottom" aria-describedby={undefined}>
            <SheetHeader>
              <SheetTitle>{card.name} · 카드 혜택</SheetTitle>
            </SheetHeader>
            <SheetBody className="max-h-[65dvh] gap-3 pb-1">
              {appliedRules.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-bold text-foreground">{appliedRules[0]?.applied?.title ?? '적용 혜택'}</h3>
                  <div className="divide-y divide-border/70 rounded-lg bg-muted/45 px-3 py-1">
                    {appliedRules.map((rule) => {
                      const appliedAmount = rule.applied?.amount ?? null;
                      const appliedTier = appliedAmount === null || card.needsReview ? undefined : rule.tiers.findLast((tier) => appliedAmount >= tier.threshold);
                      return (
                        <div key={rule.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="text-[11px] text-muted-foreground break-keep">{rule.applied?.basisLabel}</p>
                            <p className="font-semibold text-foreground tabular-nums">
                              {appliedAmount === null ? '미확인' : formatWon(appliedAmount)}
                              {rule.applied?.amountNote ? <span className="ml-1 font-normal text-muted-foreground">({rule.applied.amountNote})</span> : null}
                            </p>
                          </div>
                          {card.needsReview ? (
                            <Badge variant="warning" className="shrink-0">
                              조건 확인 필요
                            </Badge>
                          ) : appliedTier ? (
                            <Badge variant="positive" className="shrink-0">
                              {appliedTier.step}단계 적용 중
                            </Badge>
                          ) : (
                            <Badge variant="neutral" className="shrink-0">
                              실적 미달
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : resolvedRules.every((rule) => rule.isNoCondition) ? (
                <p className="text-xs text-muted-foreground">전월·연간 실적 조건 없이 혜택을 받는 카드예요.</p>
              ) : null}
              {card.needsReview ? <p className="text-xs font-medium text-warning">카드 조건을 확인해 주세요.</p> : null}
              <CardBenefitGuide guide={card.benefitGuide} officialUrl={card.officialUrl} />
            </SheetBody>
          </SheetContent>
        </Sheet>
      ) : null}

      {stateLabel ? <span className="w-fit rounded bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{stateLabel}</span> : null}

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {card.issuer || card.last4 ? <MiniCardPlate issuer={card.issuer ?? card.name} last4={card.last4} kind={card.kind} size="sm" /> : null}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h3 className="text-sm font-bold leading-snug text-foreground break-keep sm:text-base">{card.name}</h3>
            <p className={cn('text-xs break-keep', card.needsReview && !hasSheetTrigger ? 'font-medium text-warning' : 'text-muted-foreground')}>{card.meta}</p>
          </div>
        </div>
        {hasSheetTrigger ? (
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        ) : totalAmount !== null ? (
          <span className="shrink-0 text-xl font-extrabold tracking-tight text-foreground tabular-nums">{formatWon(totalAmount)}</span>
        ) : null}
      </div>

      {paymentSummary ? <div className="relative z-20 border-t border-border pt-3">{paymentSummary}</div> : null}

      {hasSheetTrigger && (appliedRules.length > 0 || isAllNoCondition) ? (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-xs font-bold text-foreground">{appliedRules[0]?.applied?.title ?? (period ? `${period.month}월 적용 혜택` : '적용 혜택')}</p>
          {isAllNoCondition ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">실적 조건 없음</span>
              <Badge variant="positive" className="whitespace-nowrap">
                조건 없이 적용
              </Badge>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {appliedRules.map((rule) => {
                const appliedAmount = rule.applied?.amount ?? null;
                const appliedTier = appliedAmount === null || card.needsReview ? undefined : rule.tiers.findLast((tier) => appliedAmount >= tier.threshold);
                return (
                  <div key={rule.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{formatRuleKindLabel(rule.title)} 기준</span>
                    {card.needsReview ? (
                      <Badge variant="warning" className="whitespace-nowrap">
                        조건 확인 필요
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
        </div>
      ) : null}

      {/* 기준별 실적 현황 블록 */}
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <p className="text-xs font-bold text-foreground">{performanceSectionTitle}</p>
        <div className="divide-y divide-border rounded-lg border border-border bg-card px-3.5 py-1">
          {resolvedRules.map((rule) => {
            const status = rule.isNoCondition || rule.currentAmount === null ? null : getCardStatusSummary(rule.currentAmount, rule.tiers, rule.rollingAverageMonths);

            if (rule.isNoCondition) {
              return (
                <div key={rule.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-xs font-medium text-muted-foreground">{formatRuleKindLabel(rule.title)}</span>
                  <span className="text-base font-bold text-foreground tabular-nums">{rule.currentAmount === null ? '미확인' : formatWon(rule.currentAmount)}</span>
                </div>
              );
            }

            return (
              <div key={rule.id} className="flex flex-col gap-2 py-3">
                {/* Row 1: 실적 기준 제목 + 기간 보조 캡션 */}
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <span className="text-xs font-semibold text-muted-foreground">{formatRuleKindLabel(rule.title)}</span>
                  {rule.periodCaption ? <span className="text-[11px] text-muted-foreground tabular-nums">{rule.periodCaption}</span> : null}
                </div>

                {/* Row 2: 현재 실적 금액(좌) + 남은 금액/달성 상태(우) */}
                {hasSheetTrigger ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="text-lg font-extrabold tracking-tight text-foreground tabular-nums">{rule.currentAmount === null ? '미확인' : formatWon(rule.currentAmount)}</span>
                    {status ? <span className={cn('text-xs font-semibold tabular-nums break-keep', status.tone === 'positive' ? 'text-positive' : 'text-muted-foreground')}>{status.text}</span> : null}
                  </div>
                ) : status ? (
                  <p className={cn('text-xs font-semibold tabular-nums break-keep', status.tone === 'positive' ? 'text-positive' : 'text-muted-foreground')}>{status.text}</p>
                ) : null}

                {/* Row 3: 단계 진행률 바 */}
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
                              <div className="h-full bg-primary transition-all" style={{ width: `${progressPct}%` }} />
                            </div>
                            <span
                              aria-hidden
                              className={cn(
                                'absolute right-0 top-1/2 z-10 size-2.5 -translate-y-1/2 translate-x-1/2 rounded-full',
                                achieved ? 'bg-primary' : 'border border-border-strong bg-background'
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
    </div>
  );
};

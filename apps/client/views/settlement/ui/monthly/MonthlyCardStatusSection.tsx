'use client';

import { FilterMultiSelect, type PeriodMonthValue } from '@repo/ui-composition';
import { Badge, Card, CardContent, CardHeader, CardTitle, Switch, cn } from '@repo/ui-core';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, CreditCard } from 'lucide-react';
import { useState } from 'react';

import type { SettlementCardItem } from '../../model/monthly-settlement-data';

import { MonthlyCardPayments } from './MonthlyCardPayments';

import { CardPerformanceCard } from '@/entities/card';
import { hasMultipleLedgerMembers, ledgerSettingsQueryOptions, MemberAvatar, useLedgerMemberProfiles } from '@/entities/ledger';
import { CardEditDialog } from '@/features/ledger-assets';
import { formatWon, useStoredJson } from '@/shared/lib';

const isUnusedCard = (card: SettlementCardItem): boolean => {
  if (card.needsReview) return false;
  if ((card.currentPerformance ?? 0) !== 0 || (card.previousPerformance ?? 0) !== 0) return false;
  if (card.bills.some((bill) => bill.amount !== 0)) return false;
  if (card.merchantBenefits.length) return false;
  return card.rules.every((rule) => (rule.currentAmount ?? 0) === 0 && (rule.applied?.amount ?? 0) === 0);
};

const getBenefitTotals = (items: SettlementCardItem['merchantBenefits']) => {
  let discount = 0;
  let points = 0;
  for (const item of items) {
    discount += item.discount;
    points += item.points;
  }
  return { discount, points };
};

const renderBenefitValues = (discount: number, points: number) => {
  const parts: Array<{ key: string; label: string; value: string; toneClass: string }> = [];
  if (discount > 0) parts.push({ key: 'discount', label: '할인', value: formatWon(discount), toneClass: 'text-positive' });
  if (points > 0) parts.push({ key: 'points', label: '적립', value: `${points.toLocaleString('ko-KR')}P`, toneClass: 'text-primary' });
  if (parts.length === 0) return null;

  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 tabular-nums">
      {parts.map((part, index) => (
        <span key={part.key} className="inline-flex items-baseline gap-1 whitespace-nowrap">
          {index > 0 ? (
            <span className="mr-1 text-border-strong" aria-hidden="true">
              ·
            </span>
          ) : null}
          <span className="text-[11px] font-medium text-muted-foreground">{part.label}</span>
          <span className={cn('text-xs font-bold', part.toneClass)}>{part.value}</span>
        </span>
      ))}
    </span>
  );
};

const splitCardsForGrid = (cards: SettlementCardItem[]) =>
  cards.reduce<{
    leftWeight: number;
    rightWeight: number;
    leftCards: SettlementCardItem[];
    rightCards: SettlementCardItem[];
  }>(
    (acc, card) => {
      const hasPerformanceSection = card.rules.some((rule) => !rule.isNoCondition);
      const rulesWeight = hasPerformanceSection ? 1 + card.rules.reduce((sum, rule) => sum + (rule.isNoCondition ? 1 : 2), 0) : 0;
      const weight = 3 + (card.cardType === 'credit' ? 1 : 0) + (card.merchantBenefits.length ? 1 : 0) + rulesWeight;
      if (acc.leftWeight <= acc.rightWeight) {
        acc.leftCards.push(card);
        acc.leftWeight += weight;
      } else {
        acc.rightCards.push(card);
        acc.rightWeight += weight;
      }
      return acc;
    },
    { leftWeight: 0, rightWeight: 0, leftCards: [], rightCards: [] }
  );

const CollapsibleBenefitSection = ({ month, visibleBenefits, totals }: { month: number; visibleBenefits: SettlementCardItem['merchantBenefits']; totals: { discount: number; points: number } }) => {
  const [open, setOpen] = useState(false);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h3 className="text-sm font-bold text-foreground">{month}월 받은 혜택</h3>
        <span className="text-[11px] text-muted-foreground">거래일 기준 · 할인 및 적립 예정 합산</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 bg-muted/40 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-muted/70"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <span>합계</span>
            <Badge size="sm" variant="neutral" className="tabular-nums">
              {visibleBenefits.length}곳
            </Badge>
            <ChevronDown aria-hidden="true" className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
          </span>
          {renderBenefitValues(totals.discount, totals.points)}
        </button>
        {open ? (
          <ul className="divide-y divide-border/70 border-t border-border">
            {visibleBenefits.map((item) => (
              <li key={item.merchant} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs transition-colors hover:bg-muted/25">
                <span className="min-w-0 flex-1 font-medium text-foreground break-keep">{item.merchant}</span>
                <span className="shrink-0">{renderBenefitValues(item.discount, item.points)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
};

const CollapsiblePerformanceSection = ({ month, items }: { month: number; items: NonNullable<SettlementCardItem['performanceItems']> }) => {
  const [open, setOpen] = useState(false);
  const totalAmount = items.reduce((sum, item) => sum + item.performanceAmount, 0);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h3 className="text-sm font-bold text-foreground">{month}월 실적 반영 지출</h3>
        <span className="text-[11px] text-muted-foreground">예산월 기준 · 제외 건 미포함</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 bg-muted/40 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-muted/70"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <span>합계</span>
            <Badge size="sm" variant="neutral" className="tabular-nums">
              {items.length}건
            </Badge>
            <ChevronDown aria-hidden="true" className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
          </span>
          <span className="font-bold text-foreground tabular-nums">{formatWon(totalAmount)}</span>
        </button>
        {open ? (
          <ul className="divide-y divide-border/70 border-t border-border">
            {items.map((item) => (
              <li key={item.occurrenceId} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs transition-colors hover:bg-muted/25">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className="text-[11px] font-medium text-muted-foreground tabular-nums">{item.transactionDate.slice(5).replace('-', '.')}</span>
                    <span className={cn('font-medium break-keep', item.planned ? 'text-muted-foreground' : 'text-foreground')}>{item.merchant}</span>
                    {item.planned && (
                      <Badge size="sm" variant="neutral">
                        예정
                      </Badge>
                    )}
                  </div>
                  {item.payableAmount !== item.performanceAmount ? <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">결제액 {formatWon(item.payableAmount)}</p> : null}
                </div>
                <span className={cn('shrink-0 tabular-nums', item.planned ? 'text-muted-foreground' : 'font-semibold text-foreground')}>{formatWon(item.performanceAmount)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
};

const parseBoolean = (parsed: unknown): boolean | null => (typeof parsed === 'boolean' ? parsed : null);

const parseBooleanMap = (parsed: unknown): Record<string, boolean> | null => {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const entries = Object.entries(parsed as Record<string, unknown>).filter(([, value]) => typeof value === 'boolean');
  return Object.fromEntries(entries) as Record<string, boolean>;
};

export const MonthlyCardStatusSection = ({
  ledgerId,
  visibleCards,
  cardCompanyOptions,
  cardCompanies,
  onChangeCardCompanies,
  periodMonth,
  previousMonth
}: {
  ledgerId: string;
  visibleCards: SettlementCardItem[];
  cardCompanyOptions: string[];
  cardCompanies: Set<string>;
  onChangeCardCompanies: (next: Set<string>) => void;
  periodMonth: PeriodMonthValue;
  previousMonth: PeriodMonthValue;
}) => {
  const [includePlannedByCard, setIncludePlannedByCard] = useStoredJson<Record<string, boolean>>(
    ledgerId ? `miriondon:settlement:include-planned-by-card:${ledgerId}` : '',
    {},
    parseBooleanMap
  );
  const [unusedOpen, setUnusedOpen] = useStoredJson<boolean>(ledgerId ? `miriondon:settlement:unused-cards-open:${ledgerId}` : '', false, parseBoolean);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const memberProfiles = useLedgerMemberProfiles(ledgerId);
  const showCardOwner = hasMultipleLedgerMembers(memberProfiles.data?.profiles ?? []);
  const settingsQuery = useQuery({
    ...ledgerSettingsQueryOptions(ledgerId),
    enabled: Boolean(ledgerId && editingCardId)
  });
  const editingCard = editingCardId ? (settingsQuery.data?.cards.find((item) => item.id === editingCardId) ?? null) : null;

  const renderCard = (card: SettlementCardItem) => {
    // 실적 기준만 바꾸고 적용 혜택과 카드 청구액은 유지한다. 분기·연간 실적은 월별 내역 합산으로 대체할 수 없다.
    const items = card.performanceItems ?? [];
    const hasPlanned = items.some((item) => item.planned) || card.rules.some((rule) => rule.amountThroughToday !== undefined);
    const cardIncludePlanned = includePlannedByCard[card.id] ?? true;
    const showActual = !cardIncludePlanned && hasPlanned;
    const visibleItems = showActual ? items.filter((item) => !item.planned) : items;
    const visibleBenefits = card.merchantBenefits.filter((item) => item.discount > 0 || item.points > 0);
    const benefitTotals = getBenefitTotals(visibleBenefits);
    const hasRecordedBenefit = benefitTotals.discount > 0 || benefitTotals.points > 0;

    return (
      <CardPerformanceCard
        key={card.id}
        card={{
          id: card.id,
          name: card.name,
          issuer: card.issuer,
          last4: card.lastFour,
          plateColor: card.plateColor,
          plateOrientation: card.plateOrientation,
          plateLabel: card.plateLabel,
          kind: card.cardType,
          tiers: card.tiers,
          rules: showActual ? card.rules.map((rule) => (rule.amountThroughToday === undefined ? rule : { ...rule, currentAmount: rule.amountThroughToday })) : card.rules,
          needsReview: card.needsReview,
          benefitDescription: card.benefitDescription,
          officialUrl: card.officialUrl,
          meta: showCardOwner ? <MemberAvatar ledgerId={ledgerId} memberId={card.ownerMemberId} size="xs" variant="compact" /> : undefined,
          totalAmount: showActual && items.length ? visibleItems.reduce((sum, item) => sum + item.performanceAmount, 0) : card.currentPerformance
        }}
        performanceHeaderAction={
          hasPlanned ? (
            <label
              className="relative z-20 inline-flex cursor-pointer items-center gap-1 select-none"
              onClick={(event) => event.stopPropagation()}
            >
              <Switch
                aria-label={`${card.name} 예정 지출 포함`}
                checked={cardIncludePlanned}
                onCheckedChange={(checked) => setIncludePlannedByCard((prev) => ({ ...prev, [card.id]: checked }))}
                wrapperClassName="min-h-0 min-w-0"
                className="relative !h-4 !w-7 p-[2px] after:absolute after:-inset-2 [&>span]:!size-3 [&>span[data-state=checked]]:!translate-x-3"
              />
              <span className="text-[11px] font-medium text-muted-foreground">예정 포함</span>
            </label>
          ) : undefined
        }
        paymentSummary={card.cardType === 'credit' ? <MonthlyCardPayments cardName={card.name} period={periodMonth} bills={card.bills} /> : undefined}
        benefitSummary={
          hasRecordedBenefit ? (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">{periodMonth.month}월 받은 혜택</span>
              {renderBenefitValues(benefitTotals.discount, benefitTotals.points)}
            </div>
          ) : undefined
        }
        benefitDetails={hasRecordedBenefit ? <CollapsibleBenefitSection month={periodMonth.month} visibleBenefits={visibleBenefits} totals={benefitTotals} /> : undefined}
        performanceDetails={visibleItems.length ? <CollapsiblePerformanceSection month={periodMonth.month} items={visibleItems} /> : undefined}
        period={{ month: periodMonth.month, previousMonth: previousMonth.month, previousAmount: card.previousPerformance }}
        onEditCard={() => setEditingCardId(card.id)}
      />
    );
  };

  const renderCardGrid = (cards: SettlementCardItem[]) => {
    const { leftCards, rightCards } = splitCardsForGrid(cards);
    return (
      <>
        <div className="flex flex-col gap-3 md:hidden">{cards.map(renderCard)}</div>
        <div className="hidden items-start gap-3 md:grid md:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">{leftCards.map(renderCard)}</div>
          <div className="flex min-w-0 flex-col gap-3">{rightCards.map(renderCard)}</div>
        </div>
      </>
    );
  };

  const activeCards = visibleCards.filter((card) => !isUnusedCard(card));
  const unusedCards = visibleCards.filter(isUnusedCard);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <CardTitle>카드 현황</CardTitle>
        <div className="flex flex-wrap gap-2">
          <FilterMultiSelect label="카드사" options={cardCompanyOptions} selected={cardCompanies} onChange={onChangeCardCompanies} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {visibleCards.length ? (
          <>
            {activeCards.length ? renderCardGrid(activeCards) : <p className="py-2 text-center text-sm text-muted-foreground">이번 달 사용 내역이 있는 카드가 없어요.</p>}
            {unusedCards.length ? (
              <div className="pt-1">
                <button
                  type="button"
                  aria-expanded={unusedOpen}
                  aria-controls="monthly-unused-cards"
                  onClick={() => setUnusedOpen((open) => !open)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary',
                    unusedOpen ? 'border-primary/35 bg-primary-tint/50' : 'border-border-strong/80 bg-background/80 hover:border-primary/35 hover:bg-primary-tint/35'
                  )}
                >
                  <span className="inline-flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
                      <CreditCard aria-hidden="true" className="size-3.5" />
                    </span>
                    <span className="truncate text-sm font-bold text-foreground">미사용 카드</span>
                    <Badge size="sm" variant="wine" className="shrink-0 tabular-nums">
                      {unusedCards.length}장
                    </Badge>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                    <span>{unusedOpen ? '접기' : '펼치기'}</span>
                    <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform duration-200', unusedOpen && 'rotate-180')} />
                  </span>
                </button>
                <div
                  id="monthly-unused-cards"
                  aria-hidden={!unusedOpen}
                  className={cn(
                    'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
                    unusedOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  )}
                >
                  <div className="min-h-0 overflow-hidden" inert={!unusedOpen || undefined}>
                    <div className="pt-3">{renderCardGrid(unusedCards)}</div>
                  </div>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">조건에 맞는 카드가 없어요.</p>
        )}
      </CardContent>
      {editingCard && settingsQuery.data ? <CardEditDialog card={editingCard} settings={settingsQuery.data} onClose={() => setEditingCardId(null)} /> : null}
    </Card>
  );
};

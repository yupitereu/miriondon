'use client';

import { FilterMultiSelect, type PeriodMonthValue } from '@repo/ui-composition';
import { Card, CardContent, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

import type { SettlementCardItem } from '../../model/monthly-settlement-data';

import { MonthlyCardPayments } from './MonthlyCardPayments';

import { CardPerformanceCard } from '@/entities/card';
import { MemberAvatar } from '@/entities/ledger';

const isUnusedCard = (card: SettlementCardItem): boolean => {
  if (card.needsReview) return false;
  if ((card.currentPerformance ?? 0) !== 0 || (card.previousPerformance ?? 0) !== 0) return false;
  if (card.bills.some((bill) => bill.amount !== 0)) return false;
  return card.rules.every((rule) => (rule.currentAmount ?? 0) === 0 && (rule.applied?.amount ?? 0) === 0);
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
      const weight = 3 + (card.cardType === 'credit' ? 1 : 0) + rulesWeight;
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
  const [unusedOpen, setUnusedOpen] = useState(false);

  const renderCard = (card: SettlementCardItem) => (
    <CardPerformanceCard
      key={card.id}
      card={{
        id: card.id,
        name: card.name,
        issuer: card.issuer,
        last4: card.lastFour,
        kind: card.cardType,
        tiers: card.tiers,
        rules: card.rules,
        needsReview: card.needsReview,
        benefitDescription: card.benefitDescription,
        officialUrl: card.officialUrl,
        meta: (
          <span className="inline-flex flex-wrap items-center gap-1.5 tabular-nums">
            <MemberAvatar ledgerId={ledgerId} memberId={card.ownerMemberId} size="xs" variant="compact" />
            <span>{card.lastFour}</span>
          </span>
        ),
        totalAmount: card.currentPerformance
      }}
      paymentSummary={card.cardType === 'credit' ? <MonthlyCardPayments cardName={card.name} period={periodMonth} bills={card.bills} /> : undefined}
      period={{ month: periodMonth.month, previousMonth: previousMonth.month, previousAmount: card.previousPerformance }}
    />
  );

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
            {activeCards.length ? (
              renderCardGrid(activeCards)
            ) : (
              <p className="py-2 text-center text-sm text-muted-foreground">이번 달 사용 내역이 있는 카드가 없어요.</p>
            )}
            {unusedCards.length ? (
              <div className="border-t border-border">
                <button
                  type="button"
                  aria-expanded={unusedOpen}
                  aria-controls="monthly-unused-cards"
                  onClick={() => setUnusedOpen((open) => !open)}
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 text-left text-sm font-semibold text-primary"
                >
                  <span>미사용 카드 ({unusedCards.length}장)</span>
                  <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 transition-transform', unusedOpen && 'rotate-180')} />
                </button>
                <div id="monthly-unused-cards" className={cn('pt-1', !unusedOpen && 'hidden')}>
                  {renderCardGrid(unusedCards)}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">조건에 맞는 카드가 없어요.</p>
        )}
      </CardContent>
    </Card>
  );
};

'use client';

import { FilterMultiSelect, type PeriodMonthValue } from '@repo/ui-composition';
import { Card, CardContent, CardHeader, CardTitle } from '@repo/ui-core';

import type { SettlementCardItem } from '../../model/monthly-settlement-data';

import { MonthlyCardPayments } from './MonthlyCardPayments';

import { CardPerformanceCard } from '@/entities/card';
import { MemberAvatar } from '@/entities/ledger';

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

  const { leftCards, rightCards } = visibleCards.reduce<{
    leftWeight: number;
    rightWeight: number;
    leftCards: SettlementCardItem[];
    rightCards: SettlementCardItem[];
  }>(
    (acc, card) => {
      const weight = 1 + card.rules.length * 2 + (card.cardType === 'credit' ? 1 : 0);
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

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <CardTitle>카드 현황</CardTitle>
        <div className="flex flex-wrap gap-2">
          <FilterMultiSelect label="카드사" options={cardCompanyOptions} selected={cardCompanies} onChange={onChangeCardCompanies} />
        </div>
      </CardHeader>
      <CardContent>
        {visibleCards.length ? (
          <>
            <div className="flex flex-col gap-3 md:hidden">{visibleCards.map(renderCard)}</div>
            <div className="hidden items-start gap-3 md:grid md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-3">{leftCards.map(renderCard)}</div>
              <div className="flex min-w-0 flex-col gap-3">{rightCards.map(renderCard)}</div>
            </div>
          </>
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">조건에 맞는 카드가 없어요.</p>
        )}
      </CardContent>
    </Card>
  );
};

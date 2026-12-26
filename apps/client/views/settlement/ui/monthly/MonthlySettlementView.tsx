'use client';

import { getKstDateParts } from '@repo/domain';
import { SummaryHeroCard, type PeriodMonthValue, type SummaryHeroGroup, type SummaryHeroMetric } from '@repo/ui-composition';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@repo/ui-core';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { CategoryBudgetItem, SettlementAccountPayment, SettlementCardItem, SettlementDailyPoint, SettlementIncomeEntry } from '../../model/monthly-settlement-data';
import { resolveExpenseStructure } from '../shared/RatioBreakdownCard';

import { InitialCarryoverEditor } from './InitialCarryoverEditor';
import { MonthlyBudgetSection } from './MonthlyBudgetSection';
import { MonthlyCardAccountPayments } from './MonthlyCardAccountPayments';
import { MonthlyCardStatusSection } from './MonthlyCardStatusSection';
import { MonthlyIncomeSection } from './MonthlyIncomeSection';
import { MonthlyOverviewCharts } from './MonthlyOverviewCharts';
import { MonthlySpendingReviewModal } from './MonthlySpendingReviewModal';

import { formatSignedWon, formatWon } from '@/shared/lib';
import type { SettlementExpenseStructureDto, SettlementInitialCarryoverDto } from '@/shared/types';

export const MonthlySettlementView = ({
  ledgerId,
  periodMonth,
  previousMonth,
  hasMonthBudgets,
  activeCategoryCount,
  hasMonthIncome,
  budgetIncome,
  fixedIncome,
  variableIncome,
  categoryBudgets,
  totals,
  plannedSpent,
  expenseStructure,
  budgetNatureFilter,
  onChangeBudgetNatureFilter,
  sectionCategoryBudgets,
  isAllOwners,
  hasSelectedOwners,
  selectedOwnerSummary,
  selectedOwnerMemberIds,
  filteredPrevExpenseTotal,
  dailyCumulativeCurrent,
  dailyCumulativePrevious,
  referenceDay,
  filteredMonthIncomes,
  filteredIncomeTotal,
  incomeMonthDiff,
  accountPayments,
  hasAnyCards,
  visibleCards,
  cardCompanyOptions,
  cardCompanies,
  onChangeCardCompanies,
  initialCarryover,
  onCreateMonth,
  creatingMonth
}: {
  ledgerId: string;
  periodMonth: PeriodMonthValue;
  previousMonth: PeriodMonthValue;
  hasMonthBudgets: boolean;
  activeCategoryCount: number;
  hasMonthIncome: boolean;
  budgetIncome: number;
  fixedIncome: number;
  variableIncome: number;
  categoryBudgets: CategoryBudgetItem[];
  totals: { budget: number; carryOver: number; spent: number; filteredSpent: number; savingSpent: number };
  plannedSpent: number;
  expenseStructure: SettlementExpenseStructureDto;
  budgetNatureFilter: 'all' | 'consumption' | 'saving';
  onChangeBudgetNatureFilter: (next: 'all' | 'consumption' | 'saving') => void;
  sectionCategoryBudgets: CategoryBudgetItem[];
  isAllOwners: boolean;
  hasSelectedOwners: boolean;
  selectedOwnerSummary: string;
  selectedOwnerMemberIds: Set<string>;
  filteredPrevExpenseTotal: number;
  dailyCumulativeCurrent: SettlementDailyPoint[];
  dailyCumulativePrevious: SettlementDailyPoint[];
  referenceDay: number;
  filteredMonthIncomes: SettlementIncomeEntry[];
  filteredIncomeTotal: number;
  incomeMonthDiff: number | null;
  accountPayments: SettlementAccountPayment[];
  hasAnyCards: boolean;
  visibleCards: SettlementCardItem[];
  cardCompanyOptions: string[];
  cardCompanies: Set<string>;
  onChangeCardCompanies: (next: Set<string>) => void;
  initialCarryover: SettlementInitialCarryoverDto | null;
  onCreateMonth: () => void;
  creatingMonth: boolean;
}) => {
  const router = useRouter();
  const totalConsumptionSpent = totals.spent - totals.savingSpent;
  const filteredExpenseStructure = resolveExpenseStructure(expenseStructure, isAllOwners ? null : selectedOwnerMemberIds);
  const remainingTotal = totals.budget + totals.carryOver - totals.spent;
  const totalAvailable = totals.budget + totals.carryOver;
  const confirmedSpent = totals.spent - plannedSpent;
  const todayKst = getKstDateParts();
  const isCurrentMonth = periodMonth.year === todayKst.year && periodMonth.month === todayKst.month;
  const daysInMonth = new Date(periodMonth.year, periodMonth.month, 0).getDate();
  const remainingDays = Math.max(1, daysInMonth - todayKst.day + 1);
  const showDailyAverage = isCurrentMonth && remainingTotal > 0;
  const dailyAverageBudget = showDailyAverage ? Math.floor(remainingTotal / remainingDays) : 0;
  const heroGroups: SummaryHeroGroup[] = [
    {
      key: 'budget-pace',
      items: [
        { label: '예산', value: formatWon(totalAvailable), helpLabel: '예산 기준 안내', helpText: '전월 이월금과 이번 달 예산을 합산한 금액이에요.' },
        ...(showDailyAverage
          ? [
              {
                label: '일일 권장 예산',
                value: formatWon(dailyAverageBudget),
                helpLabel: '일일 권장 예산 안내',
                helpText: `남은 예산을 오늘 포함 남은 ${remainingDays}일로 나눈 하루 사용 가능 금액이에요.`
              }
            ]
          : [])
      ]
    },
    {
      key: 'carryover-income',
      items: [
        { label: '전월 이월', value: formatWon(totals.carryOver) },
        { label: '월 수입', value: formatWon(budgetIncome) }
      ]
    },
    {
      key: 'expenses',
      items: [
        { label: '확정 지출', value: formatWon(confirmedSpent) },
        { label: '예정 지출', value: formatWon(plannedSpent) }
      ]
    }
  ];
  const mobileSummary: SummaryHeroMetric[] = [
    { label: '예산', value: formatWon(totalAvailable) },
    { label: '지출', value: formatWon(totals.spent) }
  ];
  const incomeSection = (
    <MonthlyIncomeSection
      periodMonth={periodMonth}
      filteredMonthIncomes={filteredMonthIncomes}
      filteredIncomeTotal={filteredIncomeTotal}
      incomeMonthDiff={incomeMonthDiff}
      previousMonthNumber={previousMonth.month}
    />
  );

  const emptyCardStatus = (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>카드 현황</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">등록된 카드가 없어요.</p>
          <Button asChild type="button" variant="outline" size="sm">
            <Link href="/settings/cards">카드 등록</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="flex flex-col gap-stack-mobile lg:gap-stack-desktop">
      {hasMonthBudgets ? (
        <>
          <section aria-label="월별 예산 요약">
            <SummaryHeroCard
              variant="hero"
              title="남은 생활비"
              titleAs="span"
              helpLabel="남은 생활비 계산 기준 보기"
              helpText={
                <div className="space-y-3">
                  <p className="font-bold text-foreground">남은 생활비는 어떻게 계산되나요?</p>
                  <p className="text-muted-foreground">
                    카드값·계좌·현금 지출과 예정 지출을 모두 빼서 <strong className="font-bold text-foreground">지금 실제로 써도 되는 돈</strong>을 보여드려요.
                  </p>
                  <dl className="space-y-1 rounded-lg bg-muted/50 p-2.5 text-[11px] tabular-nums">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">전월 이월금</dt>
                      <dd className="font-semibold text-foreground">{formatSignedWon(totals.carryOver)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">이번 달 예산</dt>
                      <dd className="font-semibold text-foreground">{formatSignedWon(totals.budget)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">지출 (카드·예정 포함)</dt>
                      <dd className="font-semibold text-expense">-{formatWon(totals.spent)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-t border-border pt-1.5 font-bold">
                      <dt className="text-foreground">남은 생활비</dt>
                      <dd className="text-primary">{formatWon(remainingTotal)}</dd>
                    </div>
                  </dl>
                </div>
              }
              badge={
                remainingTotal < 0 || !isAllOwners ? (
                  <>
                    {remainingTotal < 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/25 px-3 py-0.5 text-[11px] font-semibold text-rose-100">
                        <AlertTriangle aria-hidden="true" className="size-3" />
                        예산 초과
                      </span>
                    ) : null}
                    {!isAllOwners ? <span className="rounded-full bg-hero-foreground/15 px-2 py-0.5 text-[11px] font-semibold text-hero-foreground">가계부 전체</span> : null}
                  </>
                ) : null
              }
              action={
                <button
                  type="button"
                  onClick={() => router.push('/assets')}
                  className="-my-2 inline-flex min-h-9 cursor-pointer items-center gap-0.5 text-xs font-bold text-hero-foreground/90 hover:underline"
                >
                  자산 현황 <ChevronRight aria-hidden="true" className="size-4" />
                </button>
              }
              value={formatWon(remainingTotal)}
              subContent={remainingTotal < 0 ? <p className="text-xs text-hero-foreground/85 break-keep">이월 포함 예산을 {formatWon(-remainingTotal)} 초과했어요.</p> : null}
              groups={heroGroups}
              mobileSummary={mobileSummary}
            />
          </section>

          {isAllOwners && referenceDay > 0 && confirmedSpent > 0 && totalConsumptionSpent > 0 ? (
            <MonthlySpendingReviewModal ledgerId={ledgerId} periodMonth={periodMonth} referenceDay={referenceDay} />
          ) : null}

          <MonthlyOverviewCharts
            hasMonthIncome={hasMonthIncome}
            budgetIncome={budgetIncome}
            fixedIncome={fixedIncome}
            variableIncome={variableIncome}
            totalSpent={totals.spent}
            savingSpent={totals.savingSpent}
            totalConsumptionSpent={totalConsumptionSpent}
            fixedSpent={filteredExpenseStructure.fixedSpent}
            variableSpent={filteredExpenseStructure.variableSpent}
            categoryBudgets={categoryBudgets}
          />

          <MonthlyCardAccountPayments ledgerId={ledgerId} accountPayments={accountPayments} period={periodMonth} selectedOwnerMemberIds={isAllOwners ? null : selectedOwnerMemberIds} />

          <div className={hasAnyCards ? 'grid grid-cols-1 gap-3 lg:grid-cols-2' : undefined}>
            <MonthlyBudgetSection
              ledgerId={ledgerId}
              plannedSpent={plannedSpent}
              periodMonth={periodMonth}
              previousMonth={previousMonth}
              budgetNatureFilter={budgetNatureFilter}
              onChangeBudgetNatureFilter={onChangeBudgetNatureFilter}
              sectionCategoryBudgets={sectionCategoryBudgets}
              isAllOwners={isAllOwners}
              hasSelectedOwners={hasSelectedOwners}
              selectedOwnerSummary={selectedOwnerSummary}
              filteredPrevExpenseTotal={filteredPrevExpenseTotal}
              dailyCumulativeCurrent={dailyCumulativeCurrent}
              dailyCumulativePrevious={dailyCumulativePrevious}
              referenceDay={referenceDay}
              initialCarryoverAction={
                initialCarryover?.categories.length ? <InitialCarryoverEditor key={initialCarryover.monthId} ledgerId={ledgerId} period={periodMonth} initialCarryover={initialCarryover} /> : null
              }
            />
            {hasAnyCards ? incomeSection : null}
          </div>
        </>
      ) : activeCategoryCount === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-sm font-semibold text-foreground">예산 분류를 먼저 만들어 주세요.</p>
          <p className="text-xs text-muted-foreground">분류와 기본 예산을 정한 뒤 {periodMonth.month}월 예산을 시작할 수 있어요.</p>
          <Button asChild type="button" variant="primary" size="sm">
            <Link href="/settings/budget">분류 · 예산 설정하기</Link>
          </Button>
        </Card>
      ) : (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-sm font-semibold text-foreground">{periodMonth.month}월 예산이 아직 준비되지 않았어요.</p>
          <p className="text-xs text-muted-foreground">등록된 {activeCategoryCount}개 분류의 기본 예산을 불러와 이번 달 결산을 시작할 수 있어요.</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="primary" size="sm" disabled={creatingMonth} onClick={onCreateMonth}>
              {creatingMonth ? '생성 중…' : `${periodMonth.month}월 예산 시작하기`}
            </Button>
            <Button asChild type="button" variant="outline" size="sm">
              <Link href="/settings/budget">분류 · 예산 수정</Link>
            </Button>
          </div>
        </Card>
      )}

      {!hasAnyCards ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {incomeSection}
          {emptyCardStatus}
        </div>
      ) : (
        <>
          {!hasMonthBudgets ? incomeSection : null}
          <MonthlyCardStatusSection
            ledgerId={ledgerId}
            visibleCards={visibleCards}
            cardCompanyOptions={cardCompanyOptions}
            cardCompanies={cardCompanies}
            onChangeCardCompanies={onChangeCardCompanies}
            periodMonth={periodMonth}
            previousMonth={previousMonth}
          />
        </>
      )}
    </div>
  );
};

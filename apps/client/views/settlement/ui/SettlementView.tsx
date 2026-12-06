'use client';

import { PeriodPicker, SummaryHeroCard, type PeriodMonthValue } from '@repo/ui-composition';
import { Badge, Card, CardContent, CardHeader, CardTitle, NoticeBox, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { ArrowDownRight, ArrowUpRight, CircleHelp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { AppShell } from '@/widgets/app-shell';

export type SettlementMode = 'monthly' | 'annual';

const MONTH_NAMES = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'];
const MONTHLY_EXPENSES = [3_860_000, 4_120_000, 3_710_000, 4_260_000, 4_010_000, 3_940_000, 4_380_000, 4_090_000, 3_780_000, 4_230_000, 4_180_000, 0];
const MONTHLY_INCOMES = [6_320_000, 6_320_000, 6_420_000, 6_320_000, 7_310_000, 6_320_000, 6_320_000, 6_320_000, 6_320_000, 6_320_000, 6_320_000, 0];
const ANNUAL_EXPENSES_2025 = [...MONTHLY_EXPENSES.slice(0, 11).map((amount) => Math.round((amount * 0.93) / 1000) * 1000), 3_980_000];
const ANNUAL_INCOMES_2025 = [...MONTHLY_INCOMES.slice(0, 11).map((amount) => Math.round((amount * 0.95) / 1000) * 1000), 6_000_000];
const CATEGORIES = [
  { name: '식비', spent: 684_000, budget: 700_000, tone: 'bg-chart-1' },
  { name: '생활', spent: 392_000, budget: 400_000, tone: 'bg-chart-2' },
  { name: '주거', spent: 548_000, budget: 600_000, tone: 'bg-chart-3' },
  { name: '교통', spent: 186_000, budget: 200_000, tone: 'bg-chart-4' },
  { name: '저축·투자', spent: 2_370_000, budget: 2_500_000, tone: 'bg-chart-5' }
];

const formatWon = (amount: number) => `${amount < 0 ? '−' : ''}${Math.abs(amount).toLocaleString('ko-KR')}원`;
const formatSignedWon = (amount: number) => (amount > 0 ? `+${formatWon(amount)}` : formatWon(amount));

const getMonthIndex = (period: PeriodMonthValue) => Math.max(0, Math.min(11, period.month - 1));

const getMonthCellStatus = ({ year, month }: { year: number; month?: number }) => {
  if (!month) return undefined;
  if (year === 2026 && month <= 11) return { badge: '생성됨', tone: 'default' as const };
  if (year === 2026 && month === 12) return { badge: '미생성', tone: 'muted' as const, disabled: true };
  return { disabled: true, tone: 'muted' as const };
};

const MonthlySettlement = ({ period }: { period: PeriodMonthValue }) => {
  const monthIndex = getMonthIndex(period);
  const income = MONTHLY_INCOMES[monthIndex] ?? 0;
  const expenses = MONTHLY_EXPENSES[monthIndex] ?? 0;
  const isSampleMonth = expenses > 0;
  const categories = CATEGORIES.map((category) => ({ ...category, spent: Math.round((category.spent / 4_180_000) * expenses) }));
  const categoryTotal = categories.reduce((sum, category) => sum + category.spent, 0);
  const availableBudget = categories.reduce((sum, category) => sum + category.budget, 0);
  const remaining = availableBudget - expenses;

  return (
    <div className="flex flex-col gap-stack-mobile lg:gap-stack-desktop">
      <section aria-label="월별 결산 요약">
        {isSampleMonth ? (
          <SummaryHeroCard
            variant={remaining >= 0 ? 'hero-positive' : 'hero-expense'}
            title="남은 생활비"
            helpText="전월 이월금과 이번 달 예산에서 소비 지출과 저축·투자를 차감한 금액이에요."
            value={formatWon(remaining)}
            badge={<Badge variant={remaining >= 0 ? 'positive' : 'destructive'}>{remaining >= 0 ? '예산 안' : '예산 초과'}</Badge>}
            items={[
              { label: '수입', value: formatWon(income) },
              { label: '예산', value: formatWon(availableBudget) },
              { label: '지출', value: formatWon(expenses) }
            ]}
          />
        ) : (
          <Card className="py-8 text-center">
            <p className="text-sm font-semibold text-foreground">아직 {period.month}월 결산 내역이 없어요.</p>
            <p className="mt-1 text-xs text-muted-foreground">수입과 지출을 등록하면 이곳에 월별 요약이 표시돼요.</p>
          </Card>
        )}
      </section>

      {isSampleMonth ? (
        <>
          <section aria-label="수입과 지출 비교" className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between gap-2 pb-2">
                <CardTitle>수입 대비 지출</CardTitle>
                <Badge variant="neutral" className="tabular-nums">
                  지출 {Math.round((expenses / income) * 100)}%
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <FlowBar label="수입" amount={income} max={income} tone="bg-income" />
                <FlowBar label="지출" amount={expenses} max={income} tone="bg-expense" />
                <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
                  <span className="text-muted-foreground">수입 − 지출</span>
                  <strong className="font-bold tabular-nums text-positive">{formatSignedWon(income - expenses)}</strong>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between gap-2 pb-2">
                <CardTitle>분류별 지출 비율</CardTitle>
                <span className="text-xs text-muted-foreground">{period.month}월</span>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-label="분류별 지출 비율">
                  {categories.map((category) => (
                    <span key={category.name} className={cn('h-full', category.tone)} style={{ width: `${(category.spent / categoryTotal) * 100}%` }} />
                  ))}
                </div>
                <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  {categories.map((category) => (
                    <li key={category.name} className="flex min-w-0 items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                        <span className={cn('size-2 shrink-0 rounded-full', category.tone)} />
                        <span className="truncate">{category.name}</span>
                      </span>
                      <strong className="shrink-0 tabular-nums text-foreground">{Math.round((category.spent / categoryTotal) * 100)}%</strong>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </section>

          <section aria-label="예산과 지출">
            <Card>
              <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
                <CardTitle>예산 · 지출</CardTitle>
                <span className="text-xs text-muted-foreground">이번 달</span>
              </CardHeader>
              <CardContent className="space-y-4">
                {categories.map((category) => {
                  const percent = Math.min(100, Math.round((category.spent / category.budget) * 100));
                  const overBudget = category.spent > category.budget;
                  return (
                    <div key={category.name} className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                        <span className="font-semibold">{category.name}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {formatWon(category.spent)} <span className="text-xs">/ {formatWon(category.budget)}</span>
                        </span>
                      </div>
                      <div
                        className="h-2 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-label={`${category.name} 예산 사용률`}
                        aria-valuenow={percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div className={cn('h-full rounded-full', overBudget ? 'bg-destructive' : category.tone)} style={{ width: `${percent}%` }} />
                      </div>
                      <p className={cn('text-right text-xs tabular-nums', overBudget ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                        {overBudget ? `예산 ${formatWon(category.spent - category.budget)} 초과` : `${formatWon(category.budget - category.spent)} 남음`}
                      </p>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </section>

          <section aria-label="카드 납부 예정">
            <Card>
              <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
                <div className="flex items-center gap-2">
                  <CardTitle>카드 납부 예정</CardTitle>
                  <Badge variant="warning">납부 대기</Badge>
                </div>
                <span className="text-xs text-muted-foreground">이번 달 청구</span>
              </CardHeader>
              <CardContent className="divide-y divide-border">
                <PaymentRow account="생활비 계좌" card="신한카드 · 1234" amount={1_247_800} date="12.14" />
                <PaymentRow account="공동 계좌" card="현대카드 · 5678" amount={682_400} date="12.21" />
                <PaymentRow account="생활비 계좌" card="국민카드 · 9012" amount={315_600} date="12.26" />
              </CardContent>
            </Card>
          </section>
        </>
      ) : null}
    </div>
  );
};

const FlowBar = ({ label, amount, max, tone }: { label: string; amount: number; max: number; tone: string }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <strong className={cn('tabular-nums', label === '수입' ? 'text-income' : 'text-expense')}>{formatWon(amount)}</strong>
    </div>
    <div className="h-2.5 overflow-hidden rounded-full bg-muted">
      <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.min(100, Math.round((amount / max) * 100))}%` }} />
    </div>
  </div>
);

const PaymentRow = ({ account, card, amount, date }: { account: string; card: string; amount: number; date: string }) => (
  <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm">
    <div className="min-w-0">
      <p className="truncate font-semibold">{card}</p>
      <p className="text-xs text-muted-foreground">
        {account} · 납부 예정 {date}
      </p>
    </div>
    <strong className="shrink-0 tabular-nums">{formatWon(amount)}</strong>
  </div>
);

const AnnualSettlement = ({ year }: { year: number }) => {
  const availableMonths = year === 2026 ? 11 : year === 2025 ? 12 : 0;
  const annualIncomes = year === 2025 ? ANNUAL_INCOMES_2025 : MONTHLY_INCOMES;
  const annualExpenses = year === 2025 ? ANNUAL_EXPENSES_2025 : MONTHLY_EXPENSES;
  const incomeTotal = annualIncomes.slice(0, availableMonths).reduce((sum, value) => sum + value, 0);
  const expenseTotal = annualExpenses.slice(0, availableMonths).reduce((sum, value) => sum + value, 0);
  const maxExpense = Math.max(...annualExpenses.slice(0, availableMonths), 1);

  if (availableMonths === 0) {
    return <Card className="py-8 text-center text-sm text-muted-foreground">{year}년 결산 내역이 없어요.</Card>;
  }

  return (
    <div className="flex flex-col gap-3">
      <SummaryHeroCard
        variant="hero"
        title="연간 잔액"
        value={formatWon(incomeTotal - expenseTotal)}
        items={[
          { label: '연간 수입액', value: formatWon(incomeTotal) },
          { label: '연간 지출액', value: formatWon(expenseTotal) },
          { label: '결산 월', value: `${availableMonths}개월` }
        ]}
      />
      <section aria-label="월별 수입과 지출" className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>월별 지출</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
              {annualExpenses.slice(0, availableMonths).map((amount, index) => (
                <div key={MONTH_NAMES[index]} className="flex min-w-0 flex-col items-center gap-2">
                  <div className="flex h-36 w-full items-end rounded-md bg-muted/60 p-1">
                    <div className="w-full rounded-sm bg-expense" style={{ height: `${Math.max(8, Math.round((amount / maxExpense) * 100))}%` }} />
                  </div>
                  <span className="text-[11px] text-muted-foreground">{MONTH_NAMES[index]}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>연간 핵심 통계</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <AnnualMetric icon={<ArrowUpRight aria-hidden="true" className="size-4" />} label="월평균 수입" value={formatWon(Math.round(incomeTotal / availableMonths))} tone="text-income" />
            <AnnualMetric icon={<ArrowDownRight aria-hidden="true" className="size-4" />} label="월평균 지출" value={formatWon(Math.round(expenseTotal / availableMonths))} tone="text-expense" />
            <AnnualMetric icon={<CircleHelp aria-hidden="true" className="size-4" />} label="수입 대비 지출" value={`${Math.round((expenseTotal / incomeTotal) * 100)}%`} tone="text-foreground" />
          </CardContent>
        </Card>
      </section>
      <Card>
        <CardHeader>
          <CardTitle>월별 결산</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border">
            {Array.from({ length: availableMonths }, (_, index) => index)
              .reverse()
              .map((index) => (
                <li key={MONTH_NAMES[index]} className="py-3 first:pt-0 last:pb-0">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{MONTH_NAMES[index]}</h3>
                    <strong className="text-sm tabular-nums">잔액 {formatWon((annualIncomes[index] ?? 0) - (annualExpenses[index] ?? 0))}</strong>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div className="flex min-w-0 justify-between gap-1 sm:block">
                      <dt className="text-muted-foreground">수입</dt>
                      <dd className="whitespace-nowrap text-right font-semibold tabular-nums text-income">{formatWon(annualIncomes[index] ?? 0)}</dd>
                    </div>
                    <div className="flex min-w-0 justify-between gap-1 sm:block">
                      <dt className="text-muted-foreground">지출</dt>
                      <dd className="whitespace-nowrap text-right font-semibold tabular-nums text-expense">{formatWon(annualExpenses[index] ?? 0)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
};

const AnnualMetric = ({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: string }) => (
  <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0">
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className={cn('flex size-7 items-center justify-center rounded-full bg-muted', tone)}>{icon}</span>
      {label}
    </div>
    <strong className={cn('text-sm tabular-nums', tone)}>{value}</strong>
  </div>
);

export const SettlementView = ({ mode }: { mode: SettlementMode }) => {
  const [month, setMonth] = useState<PeriodMonthValue>({ year: 2026, month: 11 });
  const [year, setYear] = useState(2026);

  const tabs = (
    <Tabs variant="segment" value={mode} className="w-auto">
      <TabsList className="w-auto">
        <TabsTrigger value="monthly" asChild className="px-3.5 md:px-4">
          <Link href="/settlement/monthly">월별</Link>
        </TabsTrigger>
        <TabsTrigger value="annual" asChild className="px-3.5 md:px-4">
          <Link href="/settlement/annual">연간</Link>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );

  return (
    <AppShell
      activeNav="settlement"
      title={mode === 'monthly' ? '월별 결산' : '연간 결산'}
      periodControl={
        mode === 'monthly' ? (
          <PeriodPicker mode="month" value={month} onChange={setMonth} getCellStatus={getMonthCellStatus} minYear={2026} maxYear={2026} />
        ) : (
          <PeriodPicker mode="year" value={year} onChange={setYear} minYear={2025} maxYear={2026} />
        )
      }
      mobileActions={tabs}
      desktopActions={tabs}
    >
      <NoticeBox variant="warning">결산 화면의 금액은 예시이며 실제 가계부 데이터가 아니에요.</NoticeBox>
      {mode === 'monthly' ? <MonthlySettlement period={month} /> : <AnnualSettlement year={year} />}
    </AppShell>
  );
};

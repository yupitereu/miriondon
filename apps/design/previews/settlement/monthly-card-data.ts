import type { PeriodMonthValue } from '@repo/ui-composition';

import type { CardPerformanceItem, CardPerformanceRuleProgress, CardTierItem } from '@/shared/CardPerformanceCard';
import { KB_EASY_SHOPPING_GUIDE, KB_EASY_SHOPPING_URL } from '@/shared/card-benefit-examples';
import { isPastTransactionDate } from '@/shared/design-date';
import { formatWon } from '@/shared/design-format';

export type CardBill = {
  amount: number;
  date: string;
  usagePeriod: string;
};

export type MonthlyCardPerformanceRuleSpec =
  | { id: string; period: '전월 1일~말일'; tiers: CardTierItem[] }
  | { id: string; period: '실적 조건 없음'; tiers: [] }
  | { id: string; period: '당분기 합산' | '직전 분기 합산'; tiers: CardTierItem[] }
  | { id: string; period: '직전 3개월 합산' | '직전 6개월 합산' | '직전 12개월 합산'; months: 3 | 6 | 12; tiers: CardTierItem[] }
  | { id: string; period: '직전 3개월 월평균' | '직전 6개월 월평균'; months: 3 | 6; tiers: CardTierItem[] }
  | { id: string; period: '카드 발급일 기준 연간'; issuedMonthDay: string; annualAccumulated: number; previousAnnualAccumulated?: number; tiers: CardTierItem[] }
  | { id: string; period: '1월~12월 기준 연간'; annualAccumulated: number; previousAnnualAccumulated?: number; tiers: CardTierItem[] }
  | { id: string; period: '기준월 기준 연간'; anchorMonth: number; annualAccumulated: number; previousAnnualAccumulated?: number; tiers: CardTierItem[] };

export type MonthlyCard = Pick<CardPerformanceItem, 'id' | 'name' | 'tiers' | 'needsReview' | 'benefitGuide' | 'officialUrl'> & {
  kind: 'credit' | 'debit';
  owner: string;
  company: string;
  last4: string;
  paymentAccountId: string;
  bills: Partial<Record<string, CardBill>>;
  performance: Partial<Record<string, number>>;
  performanceRules: MonthlyCardPerformanceRuleSpec[];
};

const TANTAN_TIERS: CardTierItem[] = [
  { step: 1, threshold: 300000, benefits: [{ name: '생활 영역 할인', limit: '월 한도 10,000원' }] },
  { step: 2, threshold: 600000, benefits: [{ name: '생활 영역 할인', limit: '월 한도 20,000원' }] }
];

const KB_MONTHLY_TIERS: CardTierItem[] = [
  { step: 1, threshold: 500000, benefits: [] },
  { step: 2, threshold: 1000000, benefits: [] },
  { step: 3, threshold: 1500000, benefits: [] }
];

export const MONTHLY_CARDS: MonthlyCard[] = [
  {
    id: 'card-a',
    name: 'KB국민 Easy shopping 티타늄카드',
    kind: 'credit',
    owner: '영수',
    company: 'KB국민카드',
    last4: '1234',
    paymentAccountId: 'asset-jieun-shinhan-card',
    bills: {
      '2026.10': { amount: 285400, date: '10.25', usagePeriod: '09.01–09.30' },
      '2026.11': { amount: 482300, date: '11.25', usagePeriod: '10.01–10.31' },
      '2026.12': { amount: 526500, date: '12.25', usagePeriod: '11.01–11.30' }
    },
    performance: { '2026.09': 280000, '2026.10': 650000, '2026.11': 480000 },
    benefitGuide: KB_EASY_SHOPPING_GUIDE,
    officialUrl: KB_EASY_SHOPPING_URL,
    tiers: KB_MONTHLY_TIERS,
    performanceRules: [
      { id: 'card-a-monthly', period: '전월 1일~말일', tiers: KB_MONTHLY_TIERS },
      { id: 'card-a-quarter', period: '당분기 합산', tiers: [{ step: 1, threshold: 4000000, benefits: [] }] },
      {
        id: 'card-a-annual',
        period: '카드 발급일 기준 연간',
        issuedMonthDay: '03.15',
        annualAccumulated: 4250000,
        previousAnnualAccumulated: 6420000,
        tiers: [{ step: 1, threshold: 6000000, benefits: [] }]
      }
    ]
  },
  {
    id: 'card-b',
    name: '국민카드 탄탄대로',
    kind: 'credit',
    owner: '영숙',
    company: 'KB국민카드',
    last4: '5678',
    paymentAccountId: 'asset-minji-kb-card',
    bills: {
      '2026.10': { amount: 287600, date: '10.28', usagePeriod: '09.15–10.14' },
      '2026.11': { amount: 1326500, date: '11.28', usagePeriod: '10.15–11.14' },
      '2026.12': { amount: 342000, date: '12.28', usagePeriod: '11.15–12.14' }
    },
    performance: { '2026.08': 410000, '2026.09': 355000, '2026.10': 355000, '2026.11': 310000 },
    needsReview: true,
    tiers: TANTAN_TIERS,
    performanceRules: [{ id: 'card-b-rolling-avg', period: '직전 3개월 월평균', months: 3, tiers: TANTAN_TIERS }]
  },
  {
    id: 'card-c',
    name: '신한 데일리 체크',
    kind: 'debit',
    owner: '영수',
    company: '신한카드',
    last4: '0412',
    paymentAccountId: 'asset-minji-kb-card',
    bills: {},
    performance: { '2026.10': 218000, '2026.11': 245000 },
    tiers: [],
    performanceRules: [{ id: 'card-c-none', period: '실적 조건 없음', tiers: [] }]
  }
];

const shiftMonth = (period: PeriodMonthValue, delta: number): PeriodMonthValue => {
  const date = new Date(period.year, period.month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
};

const toYmKey = (period: PeriodMonthValue): string => `${period.year}.${String(period.month).padStart(2, '0')}`;

const sumWindowMonths = (performance: Partial<Record<string, number>>, endPeriod: PeriodMonthValue, months: number): { sum: number | null; rangeLabel: string } => {
  const startPeriod = shiftMonth(endPeriod, -(months - 1));
  const rangeLabel = `${startPeriod.month}~${endPeriod.month}월`;
  let sum = 0;
  let hasAny = false;
  for (let offset = -(months - 1); offset <= 0; offset += 1) {
    const val = performance[toYmKey(shiftMonth(endPeriod, offset))];
    if (val !== undefined) {
      sum += val;
      hasAny = true;
    }
  }
  return { sum: hasAny ? sum : null, rangeLabel };
};

export const buildMonthlyCardPerformanceRules = (card: MonthlyCard, periodMonth: PeriodMonthValue, previousMonth: PeriodMonthValue): CardPerformanceRuleProgress[] =>
  card.performanceRules.map((rule) => {
    switch (rule.period) {
      case '실적 조건 없음':
        return {
          id: rule.id,
          title: `${periodMonth.month}월 이용 금액`,
          isNoCondition: true,
          currentAmount: card.performance[toYmKey(periodMonth)] ?? null,
          tiers: []
        };
      case '전월 1일~말일':
        return {
          id: rule.id,
          title: `${periodMonth.month}월 월간 실적`,
          periodCaption: '전월 1일~말일',
          applied: {
            title: `${periodMonth.month}월 적용 혜택`,
            basisLabel: `${previousMonth.month}월 인정 실적`,
            amount: card.performance[toYmKey(previousMonth)] ?? null
          },
          currentAmount: card.performance[toYmKey(periodMonth)] ?? null,
          tiers: rule.tiers
        };
      case '당분기 합산':
      case '직전 분기 합산': {
        const quarterStart = Math.floor((periodMonth.month - 1) / 3) * 3 + 1;
        const start = { year: periodMonth.year, month: quarterStart };
        const previousEnd = shiftMonth(start, -1);
        const previous = sumWindowMonths(card.performance, previousEnd, 3);
        const current = sumWindowMonths(card.performance, periodMonth, periodMonth.month - quarterStart + 1);
        return {
          id: rule.id,
          title: '분기 실적',
          periodCaption: `${periodMonth.year}.${String(quarterStart).padStart(2, '0')}~${periodMonth.year}.${String(quarterStart + 2).padStart(2, '0')} · ${periodMonth.month}월까지`,
          ...(rule.period === '직전 분기 합산' ? { applied: { title: `${periodMonth.month}월 적용 혜택`, basisLabel: `직전 분기 ${previous.rangeLabel}`, amount: previous.sum } } : {}),
          currentAmount: current.sum,
          tiers: rule.tiers
        };
      }
      case '직전 3개월 합산':
      case '직전 6개월 합산':
      case '직전 12개월 합산': {
        const appliedWin = sumWindowMonths(card.performance, previousMonth, rule.months);
        const nextWin = sumWindowMonths(card.performance, periodMonth, rule.months);
        return {
          id: rule.id,
          title: `직전 ${rule.months}개월 합산`,
          periodCaption: `${nextWin.rangeLabel} 기준`,
          applied: {
            title: `${periodMonth.month}월 적용 혜택`,
            basisLabel: `직전 ${rule.months}개월(${appliedWin.rangeLabel}) 합산`,
            amount: appliedWin.sum
          },
          currentAmount: nextWin.sum,
          tiers: rule.tiers
        };
      }
      case '직전 3개월 월평균':
      case '직전 6개월 월평균': {
        const appliedWin = sumWindowMonths(card.performance, previousMonth, rule.months);
        const nextWin = sumWindowMonths(card.performance, periodMonth, rule.months);
        return {
          id: rule.id,
          title: `직전 ${rule.months}개월 월평균`,
          periodCaption: `${nextWin.rangeLabel} 기준`,
          applied: {
            title: `${periodMonth.month}월 적용 혜택`,
            basisLabel: `직전 ${rule.months}개월(${appliedWin.rangeLabel}) 월평균`,
            amount: appliedWin.sum === null ? null : Math.round(appliedWin.sum / rule.months),
            amountNote: appliedWin.sum === null ? undefined : `합산 ${formatWon(appliedWin.sum)}`
          },
          currentAmount: nextWin.sum === null ? null : Math.round(nextWin.sum / rule.months),
          rollingAverageMonths: rule.months,
          tiers: rule.tiers
        };
      }
      case '카드 발급일 기준 연간':
        return {
          id: rule.id,
          title: '연간 실적',
          periodCaption: `${periodMonth.year}.${rule.issuedMonthDay}~${periodMonth.year + 1}.${rule.issuedMonthDay}`,
          applied:
            rule.previousAnnualAccumulated !== undefined
              ? {
                  title: `${periodMonth.month}월 적용 혜택`,
                  basisLabel: `직전 연간(${periodMonth.year - 1}.${rule.issuedMonthDay}~${periodMonth.year}.${rule.issuedMonthDay})`,
                  amount: rule.previousAnnualAccumulated
                }
              : undefined,
          currentAmount: rule.annualAccumulated,
          tiers: rule.tiers
        };
      case '기준월 기준 연간': {
        const endMonth = rule.anchorMonth === 1 ? 12 : rule.anchorMonth - 1;
        const endYear = rule.anchorMonth === 1 ? periodMonth.year : periodMonth.year + 1;
        const prevEndYear = rule.anchorMonth === 1 ? periodMonth.year - 1 : periodMonth.year;
        return {
          id: rule.id,
          title: '연간 실적',
          periodCaption: `${periodMonth.year}.${String(rule.anchorMonth).padStart(2, '0')}~${endYear}.${String(endMonth).padStart(2, '0')}`,
          applied:
            rule.previousAnnualAccumulated !== undefined
              ? {
                  title: `${periodMonth.month}월 적용 혜택`,
                  basisLabel: `직전 연간(${periodMonth.year - 1}.${String(rule.anchorMonth).padStart(2, '0')}~${prevEndYear}.${String(endMonth).padStart(2, '0')})`,
                  amount: rule.previousAnnualAccumulated
                }
              : undefined,
          currentAmount: rule.annualAccumulated,
          tiers: rule.tiers
        };
      }
      case '1월~12월 기준 연간':
        return {
          id: rule.id,
          title: '연간 실적',
          periodCaption: `${periodMonth.year}.01~${periodMonth.year}.12`,
          applied:
            rule.previousAnnualAccumulated !== undefined
              ? {
                  title: `${periodMonth.month}월 적용 혜택`,
                  basisLabel: `직전 연간(${periodMonth.year - 1}.01~${periodMonth.year - 1}.12)`,
                  amount: rule.previousAnnualAccumulated
                }
              : undefined,
          currentAmount: rule.annualAccumulated,
          tiers: rule.tiers
        };
    }
  });

export const isBillDueDatePassed = (period: PeriodMonthValue, bill?: CardBill): boolean => {
  if (!bill) return false;
  const match = /^(\d{1,2})\.(\d{1,2})$/.exec(bill.date.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const date = new Date(period.year, month - 1, day);
  if (month < 1 || month > 12 || day < 1 || date.getMonth() !== month - 1 || month !== period.month) return false;
  return isPastTransactionDate(date);
};

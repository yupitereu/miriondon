type ReviewCategory = {
  id: string;
  name: string;
  isSavings?: boolean;
};

type ReviewExpense = {
  id: string;
  transactionDate: string;
  merchant: string;
  payableAmount: string | number;
  splits: Array<{
    categoryId: string;
    grossAmount: string | number;
    discountAmount: string | number;
    feeAmount: string | number;
  }>;
  recoveries: Array<{
    targetAmount: string | number;
  }>;
};

export type MonthlySpendingReviewData = {
  categories: ReviewCategory[];
  expenses: ReviewExpense[];
};

export type ReviewInsightCard =
  | {
      id: 'peak-day';
      badge: string;
      headline: string;
      highlightValue: string;
      subtext: string;
      items: Array<{ label: string; amount: number }>;
    }
  | {
      id: 'no-spend';
      badge: string;
      headline: string;
      highlightValue: string;
      subtext: string;
      metrics: Array<{ label: string; value: string }>;
      calendar: {
        firstDayOfWeek: number;
        daysInMonth: number;
        elapsedDays: number;
        noSpendDayNumbers: number[];
      };
    }
  | {
      id: 'top-merchant';
      badge: string;
      headline: string;
      highlightValue: string;
      subtext: string;
      metrics: Array<{ label: string; value: string }>;
    }
  | {
      id: 'largest-single';
      badge: string;
      headline: string;
      highlightValue: string;
      subtext: string;
      metrics: Array<{ label: string; value: string }>;
    }
  | {
      id: 'weekday-pattern';
      badge: string;
      headline: string;
      highlightValue: string;
      subtext: string;
      weekdayPct: number;
      weekendPct: number;
      dayBars: Array<{ dayLabel: string; amount: number; pctOfMax: number; isPeak: boolean }>;
    }
  | {
      id: 'small-spends';
      badge: string;
      headline: string;
      highlightValue: string;
      subtext: string;
      items: Array<{ label: string; amount: number }>;
    };

const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const SMALL_SPEND_THRESHOLD = 10_000;

const formatWonInline = (amount: number) => `${Math.round(amount).toLocaleString('ko-KR')}원`;

type ConsumptionEntry = {
  id: string;
  date: string;
  day: number;
  dayOfWeek: number;
  merchant: string;
  categoryName: string;
  amount: number;
};

const extractConsumptionEntries = (data: MonthlySpendingReviewData, year: number, month: number, todayKey: string): ConsumptionEntry[] => {
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;
  const categoryById = new Map(data.categories.map((cat) => [cat.id, cat]));

  return data.expenses.flatMap((expense) => {
    if (!expense.transactionDate.startsWith(monthPrefix)) return [];
    if (expense.transactionDate > todayKey) return [];

    const payable = Number(expense.payableAmount) || 0;
    const recovery = expense.recoveries.reduce((sum, rec) => sum + (Number(rec.targetAmount) || 0), 0);
    const livingAmount = payable - recovery;
    if (livingAmount <= 0) return [];

    let consumptionSplitNet = 0;
    let primaryCategoryName = '기타';
    let maxSplitAmount = -1;

    for (const split of expense.splits) {
      const cat = categoryById.get(split.categoryId);
      if (cat?.isSavings) continue;
      const net = (Number(split.grossAmount) || 0) - (Number(split.discountAmount) || 0) + (Number(split.feeAmount) || 0);
      if (net <= 0) continue;
      consumptionSplitNet += net;
      if (net > maxSplitAmount) {
        maxSplitAmount = net;
        primaryCategoryName = cat?.name ?? '기타';
      }
    }

    if (consumptionSplitNet <= 0) return [];
    const amount = recovery > 0 && payable > 0 ? Math.min(livingAmount, Math.round((consumptionSplitNet * livingAmount) / payable)) : Math.min(livingAmount, consumptionSplitNet);
    if (amount <= 0) return [];

    const day = Number(expense.transactionDate.slice(8, 10));
    const dayOfWeek = new Date(year, month - 1, day).getDay();

    return [
      {
        id: expense.id,
        date: expense.transactionDate,
        day,
        dayOfWeek,
        merchant: expense.merchant.trim() || primaryCategoryName,
        categoryName: primaryCategoryName,
        amount
      }
    ];
  });
};

/** 월별 소비 내역에서 기존 결산 표에 바로 드러나지 않는 발견형 인사이트 카드 목록을 생성한다. */
export const buildMonthlySpendingReviewCards = ({
  data,
  year,
  month,
  todayKey,
  referenceDay
}: {
  data: MonthlySpendingReviewData;
  year: number;
  month: number;
  todayKey: string;
  referenceDay: number;
}): ReviewInsightCard[] => {
  if (referenceDay <= 0) return [];

  const entries = extractConsumptionEntries(data, year, month, todayKey);
  if (entries.length === 0) return [];

  const cards: ReviewInsightCard[] = [];
  const daysInMonth = new Date(year, month, 0).getDate();
  const elapsedDays = Math.min(daysInMonth, referenceDay);

  // 1. 가장 많이 쓴 날
  const byDay = new Map<number, { total: number; items: ConsumptionEntry[] }>();
  for (const entry of entries) {
    const bucket = byDay.get(entry.day) ?? { total: 0, items: [] };
    bucket.total += entry.amount;
    bucket.items.push(entry);
    byDay.set(entry.day, bucket);
  }
  const peakDayEntry = [...byDay.entries()].sort((a, b) => b[1].total - a[1].total || a[0] - b[0])[0];
  if (peakDayEntry) {
    const [peakDay, bucket] = peakDayEntry;
    const dow = DAY_LABELS[new Date(year, month - 1, peakDay).getDay()] ?? '';
    const topItems = [...bucket.items]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3)
      .map((item) => ({ label: item.merchant, amount: item.amount }));
    cards.push({
      id: 'peak-day',
      badge: '가장 많이 쓴 날',
      headline: `${month}월 ${peakDay}일 (${dow})에 가장 많이 썼어요`,
      highlightValue: formatWonInline(bucket.total),
      subtext: `총 ${bucket.items.length}건 결제${bucket.items.length > 3 ? ' 중 상위 3건' : ''}`,
      items: topItems
    });
  }

  // 2. 무지출 데이
  const noSpendDayNumbers: number[] = [];
  let longestStreak = 0;
  let currentStreak = 0;
  for (let d = 1; d <= elapsedDays; d += 1) {
    if (!byDay.has(d)) {
      noSpendDayNumbers.push(d);
      currentStreak += 1;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }
  const noSpendDays = noSpendDayNumbers.length;
  const noSpendRatio = elapsedDays > 0 ? Math.round((noSpendDays / elapsedDays) * 100) : 0;
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
  cards.push({
    id: 'no-spend',
    badge: '무지출 데이',
    headline: noSpendDays > 0 ? `한 푼도 안 쓴 날이 ${noSpendDays}일 있었어요` : `${elapsedDays}일 동안 매일 소비 기록이 있어요`,
    highlightValue: `${noSpendDays}일`,
    subtext: `경과 ${elapsedDays}일 기준 · 소비성 지출 기준`,
    metrics: [
      { label: '무지출 비율', value: `${noSpendRatio}%` },
      { label: '최장 연속 무지출', value: `${longestStreak}일` }
    ],
    calendar: {
      firstDayOfWeek,
      daysInMonth,
      elapsedDays,
      noSpendDayNumbers
    }
  });

  // 3. 가장 자주 찾은 곳 (2회 이상)
  const byMerchant = new Map<string, { count: number; total: number }>();
  for (const entry of entries) {
    const prev = byMerchant.get(entry.merchant) ?? { count: 0, total: 0 };
    prev.count += 1;
    prev.total += entry.amount;
    byMerchant.set(entry.merchant, prev);
  }
  const topMerchant = [...byMerchant.entries()].filter(([, stat]) => stat.count >= 2).sort((a, b) => b[1].count - a[1].count || b[1].total - a[1].total)[0];
  if (topMerchant) {
    const [merchantName, stat] = topMerchant;
    cards.push({
      id: 'top-merchant',
      badge: '가장 자주 결제한 곳',
      headline: `${merchantName}에서 가장 자주 결제했어요`,
      highlightValue: `${stat.count}번`,
      subtext: `총 ${formatWonInline(stat.total)} 사용`,
      metrics: [
        { label: '누적 금액', value: formatWonInline(stat.total) },
        { label: '1회 평균', value: formatWonInline(Math.round(stat.total / stat.count)) }
      ]
    });
  }

  // 4. 가장 큰 단건 지출
  const largest = [...entries].sort((a, b) => b.amount - a.amount || a.day - b.day)[0];
  if (largest) {
    const dow = DAY_LABELS[largest.dayOfWeek] ?? '';
    cards.push({
      id: 'largest-single',
      badge: '가장 큰 단건 지출',
      headline: `${largest.merchant} 결제가 가장 컸어요`,
      highlightValue: formatWonInline(largest.amount),
      subtext: `${month}월 ${largest.day}일 (${dow}) · ${largest.categoryName}`,
      metrics: [
        { label: '결제일', value: `${month}월 ${largest.day}일 (${dow})` },
        { label: '분류', value: largest.categoryName }
      ]
    });
  }

  // 5. 요일별 소비 성향
  const dowTotals = [0, 0, 0, 0, 0, 0, 0];
  let weekdayTotal = 0;
  let weekendTotal = 0;
  for (const entry of entries) {
    dowTotals[entry.dayOfWeek] = (dowTotals[entry.dayOfWeek] ?? 0) + entry.amount;
    if (entry.dayOfWeek === 0 || entry.dayOfWeek === 6) weekendTotal += entry.amount;
    else weekdayTotal += entry.amount;
  }
  const totalAll = weekdayTotal + weekendTotal;
  const maxDowAmount = Math.max(...dowTotals, 1);
  let peakDow = 0;
  for (let i = 1; i < 7; i += 1) {
    if ((dowTotals[i] ?? 0) > (dowTotals[peakDow] ?? 0)) peakDow = i;
  }
  const weekdayPct = totalAll > 0 ? Math.round((weekdayTotal / totalAll) * 100) : 0;
  const weekendPct = totalAll > 0 ? 100 - weekdayPct : 0;
  cards.push({
    id: 'weekday-pattern',
    badge: '요일별 소비 성향',
    headline: `${DAY_LABELS[peakDow]}요일에 지출이 가장 몰렸어요`,
    highlightValue: formatWonInline(dowTotals[peakDow] ?? 0),
    subtext: `평일 ${weekdayPct}% · 주말 ${weekendPct}%`,
    weekdayPct,
    weekendPct,
    dayBars: DAY_LABELS.map((dayLabel, idx) => ({
      dayLabel,
      amount: dowTotals[idx] ?? 0,
      pctOfMax: Math.round(((dowTotals[idx] ?? 0) / maxDowAmount) * 100),
      isPeak: idx === peakDow
    }))
  });

  // 6. 소액 지출 누적 (1만 원 이하 2건 이상)
  const smallEntries = entries.filter((entry) => entry.amount <= SMALL_SPEND_THRESHOLD);
  if (smallEntries.length >= 2) {
    const smallTotal = smallEntries.reduce((sum, entry) => sum + entry.amount, 0);
    const topSmall = [...smallEntries]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3)
      .map((item) => ({ label: `${month}.${String(item.day).padStart(2, '0')} ${item.merchant}`, amount: item.amount }));
    cards.push({
      id: 'small-spends',
      badge: '소액 지출 누적',
      headline: `1만 원 이하 ${smallEntries.length}건이 모였어요`,
      highlightValue: formatWonInline(smallTotal),
      subtext: `건당 평균 ${formatWonInline(Math.round(smallTotal / smallEntries.length))}`,
      items: topSmall
    });
  }

  return cards;
};

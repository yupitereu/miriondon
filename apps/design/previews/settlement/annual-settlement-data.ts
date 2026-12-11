export type AnnualOwner = 'all' | 'me' | 'family';
export type AnnualCategory = 'food' | 'living' | 'housing' | 'transport' | 'other';

export type AnnualIncome = {
  month: number;
  owner: Exclude<AnnualOwner, 'all'>;
  kind: string;
  status: 'completed' | 'planned';
  payments: { name: string; amount: number }[];
  deductions: { name: string; amount: number }[];
};

export type AnnualExpense = {
  month: number;
  owner: Exclude<AnnualOwner, 'all'>;
  category: AnnualCategory;
  amount: number;
};

export type AnnualBudget = {
  month: number;
  category: AnnualCategory;
  amount: number;
};

export const ANNUAL_OWNERS: { id: AnnualOwner; label: string }[] = [
  { id: 'all', label: '전체 구성원' },
  { id: 'me', label: '영수' },
  { id: 'family', label: '영숙' }
];

export const ANNUAL_CATEGORIES: { id: AnnualCategory; name: string; nature: 'consumption' | 'saving' }[] = [
  { id: 'food', name: '식비', nature: 'consumption' },
  { id: 'living', name: '생활', nature: 'consumption' },
  { id: 'housing', name: '주거', nature: 'consumption' },
  { id: 'transport', name: '교통', nature: 'consumption' },
  { id: 'other', name: '저축', nature: 'saving' }
];

const monthlyIncomes: AnnualIncome[] = Array.from({ length: 11 }, (_, index) => {
  const month = index + 1;
  return [
    {
      month,
      owner: 'me' as const,
      kind: '근로소득',
      status: 'completed' as const,
      payments: [{ name: '급여', amount: 3750000 }],
      deductions: [
        { name: '소득세', amount: 180000 },
        { name: '지방소득세', amount: 18000 },
        { name: '국민연금', amount: 168000 },
        { name: '건강보험료', amount: 133000 },
        { name: '장기요양보험료', amount: 17000 },
        { name: '고용보험료', amount: 34000 }
      ]
    },
    {
      month,
      owner: 'family' as const,
      kind: '근로소득',
      status: month === 11 ? ('planned' as const) : ('completed' as const),
      payments: [{ name: '급여', amount: 3100000 }],
      deductions: [
        { name: '소득세', amount: 70000 },
        { name: '지방소득세', amount: 7000 },
        { name: '국민연금', amount: 139000 },
        { name: '건강보험료', amount: 100000 },
        { name: '장기요양보험료', amount: 13000 },
        { name: '고용보험료', amount: 21000 }
      ]
    }
  ];
}).flat();

const monthlyExpenses: AnnualExpense[] = Array.from({ length: 11 }, (_, index) => {
  const month = index + 1;
  return [
    { month, owner: 'me' as const, category: 'food' as const, amount: 330000 + ((month * 73000) % 170000) },
    { month, owner: 'family' as const, category: 'food' as const, amount: 80000 + ((month * 27000) % 90000) },
    { month, owner: 'me' as const, category: 'living' as const, amount: 150000 + ((month * 39000) % 120000) },
    { month, owner: 'family' as const, category: 'housing' as const, amount: 480000 + ((month * 13000) % 70000) },
    { month, owner: 'me' as const, category: 'transport' as const, amount: 45000 + ((month * 17000) % 80000) },
    { month, owner: 'family' as const, category: 'other' as const, amount: month === 4 ? -20000 : month === 8 ? 0 : 30000 + ((month * 23000) % 100000) }
  ];
}).flat();

const monthlyBudgets: AnnualBudget[] = Array.from({ length: 11 }, (_, index) => {
  const month = index + 1;
  return [
    { month, category: 'food' as const, amount: month === 9 ? 750000 : 700000 },
    { month, category: 'living' as const, amount: 400000 },
    { month, category: 'housing' as const, amount: 600000 },
    { month, category: 'transport' as const, amount: 200000 },
    { month, category: 'other' as const, amount: 500000 }
  ];
}).flat();

export const FIRST_DEMO_LEDGER_MONTH = { year: 2025, month: 1 };

export const getAnnualExample = (year: number) => {
  if (year === 2025) {
    const prevIncomes: AnnualIncome[] = [
      ...monthlyIncomes.map((income) => ({
        ...income,
        payments: income.payments.map((row) => ({ ...row, amount: Math.round((row.amount * 0.95) / 1000) * 1000 })),
        deductions: income.deductions.map((row) => ({ ...row, amount: Math.round((row.amount * 0.95) / 1000) * 1000 }))
      })),
      ...monthlyIncomes
        .filter((income) => income.month === 11)
        .map((income) => ({
          ...income,
          month: 12,
          payments: income.payments.map((row) => ({ ...row, amount: Math.round((row.amount * 0.95) / 1000) * 1000 })),
          deductions: income.deductions.map((row) => ({ ...row, amount: Math.round((row.amount * 0.95) / 1000) * 1000 }))
        }))
    ];
    const prevExpenses: AnnualExpense[] = [
      ...monthlyExpenses.map((expense) => ({ ...expense, amount: Math.round((expense.amount * 0.93) / 1000) * 1000 })),
      ...monthlyExpenses.filter((expense) => expense.month === 11).map((expense) => ({ ...expense, month: 12, amount: Math.round((expense.amount * 0.96) / 1000) * 1000 }))
    ];
    const prevBudgets: AnnualBudget[] = [
      ...monthlyBudgets.map((budget) => ({ ...budget, amount: Math.round((budget.amount * 0.95) / 10000) * 10000 })),
      ...monthlyBudgets.filter((budget) => budget.month === 11).map((budget) => ({ ...budget, month: 12, amount: Math.round((budget.amount * 0.95) / 10000) * 10000 }))
    ];
    return {
      incomes: prevIncomes,
      expenses: prevExpenses,
      budgets: prevBudgets,
      createdMonths: Array.from({ length: 12 }, (_, index) => index + 1),
      remainingAsOfMonth: 12
    };
  }

  if (year !== 2026) {
    return { incomes: [] as AnnualIncome[], expenses: [] as AnnualExpense[], budgets: [] as AnnualBudget[], createdMonths: [] as number[], remainingAsOfMonth: year < 2026 ? 12 : null };
  }

  return {
    incomes: [
      ...monthlyIncomes,
      {
        month: 5,
        owner: 'me' as const,
        kind: '자산 처분',
        status: 'completed' as const,
        payments: [{ name: '처분대금', amount: 1000000 }],
        deductions: [{ name: '수수료', amount: 10000 }]
      }
    ],
    expenses: [...monthlyExpenses, { month: 12, owner: 'family' as const, category: 'other' as const, amount: 200000 }],
    budgets: monthlyBudgets,
    createdMonths: Array.from({ length: 11 }, (_, index) => index + 1),
    remainingAsOfMonth: 11
  };
};

export const annualIncomeNet = (income: AnnualIncome) => income.payments.reduce((sum, payment) => sum + payment.amount, 0) - income.deductions.reduce((sum, deduction) => sum + deduction.amount, 0);

export const annualIncomeExpenseChange = (incomes: AnnualIncome[], expenses: AnnualExpense[], throughMonth: number | null): number | null => {
  if (throughMonth === null || !Number.isInteger(throughMonth) || throughMonth < 1 || throughMonth > 12) return null;
  const includedIncomes = incomes.filter((item) => item.month >= 1 && item.month <= throughMonth);
  const includedExpenses = expenses.filter((item) => item.month >= 1 && item.month <= throughMonth);
  if (!includedIncomes.length && !includedExpenses.length) return null;
  if (
    !includedIncomes.every((item) => item.payments.every((row) => Number.isSafeInteger(row.amount)) && item.deductions.every((row) => Number.isSafeInteger(row.amount))) ||
    !includedExpenses.every((item) => Number.isSafeInteger(item.amount))
  )
    return null;
  const change = includedIncomes.reduce((total, item) => total + annualIncomeNet(item), 0) - includedExpenses.reduce((total, item) => total + item.amount, 0);
  return Number.isSafeInteger(change) ? change : null;
};

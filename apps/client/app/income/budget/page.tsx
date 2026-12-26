import { createRouteMetadata } from '../../route-metadata';

import { MonthlyBudgetScreen } from '@/views/income';

export const metadata = createRouteMetadata({ title: '월 예산 관리', description: '월별 수입에 맞춰 분류별 월 예산을 관리하세요.', path: '/income/budget', noIndex: true });

type SearchParams = Promise<{ month?: string | string[] }>;

export default async function IncomeBudgetPage({ searchParams }: { searchParams: SearchParams }) {
  const { month } = await searchParams;
  const match = typeof month === 'string' ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(month) : null;
  const initialPeriod = match ? { year: Number(match[1]), month: Number(match[2]) } : undefined;

  return <MonthlyBudgetScreen initialPeriod={initialPeriod} />;
}

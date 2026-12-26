import { createRouteMetadata } from '../route-metadata';

import { ExpensesScreen } from '@/views/expenses';

export const metadata = createRouteMetadata({ title: '지출 내역', description: '월별 지출과 카드 사용 내역을 확인하고 관리하세요.', path: '/expenses', noIndex: true });

type SearchParams = Promise<{ month?: string | string[] }>;

export default async function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  const { month } = await searchParams;
  const match = typeof month === 'string' ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(month) : null;
  const initialPeriod = match ? { year: Number(match[1]), month: Number(match[2]) } : undefined;

  return <ExpensesScreen initialPeriod={initialPeriod} />;
}

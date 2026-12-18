import { createRouteMetadata } from '../route-metadata';

import { IncomeScreen } from '@/views/income';

export const metadata = createRouteMetadata({ title: '수입 내역', description: '월별 수입 내역을 확인하고 관리하세요.', path: '/income', noIndex: true });

type SearchParams = Promise<{ month?: string | string[] }>;

export default async function IncomePage({ searchParams }: { searchParams: SearchParams }) {
  const { month } = await searchParams;
  const match = typeof month === 'string' ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(month) : null;
  const initialPeriod = match ? { year: Number(match[1]), month: Number(match[2]) } : undefined;

  return <IncomeScreen initialPeriod={initialPeriod} />;
}

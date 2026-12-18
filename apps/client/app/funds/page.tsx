import { createRouteMetadata } from '../route-metadata';

import { FundsScreen } from '@/views/funds';

export const metadata = createRouteMetadata({ title: '예산', description: '월별 예산과 남은 생활비를 확인하고 관리하세요.', path: '/funds', noIndex: true });

type SearchParams = Promise<{ month?: string | string[] }>;

export default async function FundsPage({ searchParams }: { searchParams: SearchParams }) {
  const { month } = await searchParams;
  const match = typeof month === 'string' ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(month) : null;
  const initialPeriod = match ? { year: Number(match[1]), month: Number(match[2]) } : undefined;

  return <FundsScreen initialPeriod={initialPeriod} />;
}

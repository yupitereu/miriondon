import { createRouteMetadata } from '../../route-metadata';

import { AnnualSettlementScreen } from '@/views/settlement';

export const metadata = createRouteMetadata({ title: '연간 결산', description: '연간 수입과 지출 흐름을 모아 확인하세요.', path: '/settlement/annual', noIndex: true });

type SearchParams = Promise<{ year?: string | string[] }>;

export default async function AnnualSettlementPage({ searchParams }: { searchParams: SearchParams }) {
  const { year } = await searchParams;
  const initialYear = typeof year === 'string' && /^(20\d{2}|2100)$/.test(year) ? Number(year) : undefined;

  return <AnnualSettlementScreen initialYear={initialYear} />;
}

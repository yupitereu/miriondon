import { AnnualSettlementScreen } from '@/views/settlement';

type SearchParams = Promise<{ year?: string | string[] }>;

export default async function AnnualSettlementPage({ searchParams }: { searchParams: SearchParams }) {
  const { year } = await searchParams;
  const initialYear = typeof year === 'string' && /^(20\d{2}|2100)$/.test(year) ? Number(year) : undefined;

  return <AnnualSettlementScreen initialYear={initialYear} />;
}

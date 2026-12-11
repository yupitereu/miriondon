import { MonthlySettlementScreen } from '@/views/settlement';

type SearchParams = Promise<{ month?: string | string[] }>;

export default async function MonthlySettlementPage({ searchParams }: { searchParams: SearchParams }) {
  const { month } = await searchParams;
  const match = typeof month === 'string' ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(month) : null;
  const initialPeriod = match ? { year: Number(match[1]), month: Number(match[2]) } : undefined;
  return <MonthlySettlementScreen key={match?.[0]} initialPeriod={initialPeriod} />;
}

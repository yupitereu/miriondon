import { SettlementPreview } from '@/previews/settlement/SettlementPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

type SettlementSearchParams = Promise<Awaited<PreviewSearchParams> & { openBudget?: string; month?: string; year?: string }>;

export default async function SettlementPreviewPage({ searchParams }: { searchParams: SettlementSearchParams }) {
  const resolved = await searchParams;
  const match = typeof resolved.month === 'string' ? /^(202[56])-(0[1-9]|1[0-2])$/.exec(resolved.month) : null;
  const yearMatch = typeof resolved.year === 'string' ? /^(202[56])$/.exec(resolved.year) : null;
  const initialPeriod = match ? { year: Number(match[1]), month: Number(match[2]) } : undefined;
  const initialYear = yearMatch ? Number(yearMatch[1]) : undefined;
  return (
    <PreviewEntry routeId="settlement" searchParams={searchParams}>
      <SettlementPreview initialBudgetOpen={resolved.openBudget === '1'} initialPeriod={initialPeriod} initialYear={initialYear} initialMode={yearMatch ? 'yearly' : 'monthly'} />
    </PreviewEntry>
  );
}

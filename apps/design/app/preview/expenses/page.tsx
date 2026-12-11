import { ExpensesPreview } from '@/previews/expenses/ExpensesPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

type ExpensesSearchParams = Promise<Awaited<PreviewSearchParams> & { month?: string }>;

export default async function ExpensesPreviewPage({ searchParams }: { searchParams: ExpensesSearchParams }) {
  const resolved = await searchParams;
  const match = typeof resolved.month === 'string' ? /^(202[56])-(0[1-9]|1[0-2])$/.exec(resolved.month) : null;
  const initialPeriod = match ? { year: Number(match[1]), month: Number(match[2]) } : undefined;

  return (
    <PreviewEntry routeId="expenses" searchParams={searchParams}>
      <ExpensesPreview initialPeriod={initialPeriod} />
    </PreviewEntry>
  );
}

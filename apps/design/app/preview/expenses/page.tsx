import { ExpensesPreview } from '@/previews/expenses/ExpensesPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default async function ExpensesPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  const { embed, standalone } = await searchParams;
  const query = embed === '1' ? '?embed=1' : standalone === '1' ? '?standalone=1' : '';

  return (
    <PreviewEntry routeId="expenses" searchParams={searchParams}>
      <ExpensesPreview cardImportHref={`/preview/card-import${query}`} />
    </PreviewEntry>
  );
}

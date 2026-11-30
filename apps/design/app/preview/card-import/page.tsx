import { CardImportPreview } from '@/previews/card-import/CardImportPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default async function CardImportPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  const { embed, standalone } = await searchParams;
  const query = embed === '1' ? '?embed=1' : standalone === '1' ? '?standalone=1' : '';

  return (
    <PreviewEntry routeId="card-import" searchParams={searchParams}>
      <CardImportPreview expensesHref={`/preview/expenses${query}`} />
    </PreviewEntry>
  );
}

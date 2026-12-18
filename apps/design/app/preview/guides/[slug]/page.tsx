import { GuidesPreview } from '@/previews/guides/GuidesPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default async function GuideDetailPreviewPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: PreviewSearchParams }) {
  const { slug } = await params;

  return (
    <PreviewEntry routeId="guides" searchParams={searchParams}>
      <GuidesPreview slug={slug === 'installments-fixed' ? 'installments' : slug} />
    </PreviewEntry>
  );
}

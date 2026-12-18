import { GuidesPreview } from '@/previews/guides/GuidesPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default function GuidesPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="guides" searchParams={searchParams}>
      <GuidesPreview />
    </PreviewEntry>
  );
}

import { InvitePreview } from '@/previews/invite/InvitePreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default function InvitePreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="invite" searchParams={searchParams}>
      <InvitePreview />
    </PreviewEntry>
  );
}

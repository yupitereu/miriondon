import { LegalDocumentPreview } from '@/previews/legal/LegalDocumentPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default function PrivacyPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="privacy" searchParams={searchParams}>
      <LegalDocumentPreview kind="privacy" />
    </PreviewEntry>
  );
}

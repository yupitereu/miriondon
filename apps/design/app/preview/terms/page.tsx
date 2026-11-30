import { LegalDocumentPreview } from '@/previews/legal/LegalDocumentPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default function TermsPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="terms" searchParams={searchParams}>
      <LegalDocumentPreview kind="terms" />
    </PreviewEntry>
  );
}

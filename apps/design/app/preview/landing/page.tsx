import { LandingPreview } from '@/previews/landing/LandingPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default function LandingPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="landing" searchParams={searchParams}>
      <LandingPreview />
    </PreviewEntry>
  );
}

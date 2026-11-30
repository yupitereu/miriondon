import { OnboardingPreview } from '@/previews/onboarding/OnboardingPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default function OnboardingPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="onboarding" searchParams={searchParams}>
      <OnboardingPreview />
    </PreviewEntry>
  );
}

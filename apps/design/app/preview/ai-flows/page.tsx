import { AiFlowsPreview } from '@/previews/ai-flows/AiFlowsPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default async function AiFlowsPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="ai-flows" searchParams={searchParams}>
      <AiFlowsPreview />
    </PreviewEntry>
  );
}

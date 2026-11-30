import { AuthPreview } from '@/previews/auth/AuthPreview';
import { PreviewEntry, type PreviewSearchParams } from '@/workbench/PreviewEntry';

export default function AuthPreviewPage({ searchParams }: { searchParams: PreviewSearchParams }) {
  return (
    <PreviewEntry routeId="auth" searchParams={searchParams}>
      <AuthPreview />
    </PreviewEntry>
  );
}

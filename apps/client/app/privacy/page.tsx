import { createRouteMetadata } from '../route-metadata';

import { LegalDocumentView } from '@/views/legal';

export const metadata = createRouteMetadata({
  title: '개인정보 처리방침',
  description: '미리온돈이 이용자의 개인정보를 어떤 목적으로 처리하고 보호하는지 확인하세요.',
  path: '/privacy'
});

export default function PrivacyPage() {
  return <LegalDocumentView kind="privacy" />;
}

import { createRouteMetadata } from '../route-metadata';

import { LegalDocumentView } from '@/views/legal';

export const metadata = createRouteMetadata({
  title: '서비스 이용약관',
  description: '미리온돈 서비스 이용 조건과 절차, 운영자와 이용자의 권리·의무 및 책임 사항을 확인하세요.',
  path: '/terms'
});

export default function TermsPage() {
  return <LegalDocumentView kind="terms" />;
}

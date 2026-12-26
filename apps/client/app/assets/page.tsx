import { createRouteMetadata } from '../route-metadata';

import { AssetsScreen } from '@/views/assets';

export const metadata = createRouteMetadata({ title: '자산', description: '계좌와 카드를 등록하고 가계부 자산을 관리하세요.', path: '/assets', noIndex: true });

export default function AssetsPage() {
  return <AssetsScreen />;
}

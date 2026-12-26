import { createRouteMetadata } from '../../route-metadata';

import { AssetCardSettingsView } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '자산·카드 설정', description: '가계부에서 사용할 계좌와 카드를 설정하세요.', path: '/settings/assets', noIndex: true });

export default function SettingsAssetsPage() {
  return <AssetCardSettingsView />;
}

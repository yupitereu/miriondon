import { createRouteMetadata } from '../../route-metadata';

import { AssetCardSettingsView } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '카드 설정', description: '가계부에서 사용할 카드를 설정하세요.', path: '/settings/cards', noIndex: true });

export default function SettingsCardsPage() {
  return <AssetCardSettingsView />;
}

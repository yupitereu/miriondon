import { createRouteMetadata } from '../../route-metadata';

import { FixedSettingsView } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '고정 지출 설정', description: '반복되는 고정 지출과 자동이체 일정을 설정하세요.', path: '/settings/fixed', noIndex: true });

export default function SettingsFixedPage() {
  return <FixedSettingsView />;
}

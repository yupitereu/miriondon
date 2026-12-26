import { createRouteMetadata } from '../../route-metadata';

import { LedgerSettingsView } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '플랜 관리', description: '가계부 플랜과 크레딧·이용권을 관리하세요.', path: '/settings/plan', noIndex: true });

export default function SettingsPlanPage() {
  return <LedgerSettingsView section="plan" />;
}

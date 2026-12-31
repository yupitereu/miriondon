import { createRouteMetadata } from '../../route-metadata';

import { LedgerSettingsView } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '구성원 관리', description: '가계부 참여·미참여 구성원과 권한을 관리하세요.', path: '/settings/members', noIndex: true });

export default function SettingsMembersPage() {
  return <LedgerSettingsView section="members" />;
}

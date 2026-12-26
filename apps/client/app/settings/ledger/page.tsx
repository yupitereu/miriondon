import { createRouteMetadata } from '../../route-metadata';

import { LedgerSettingsView } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '가계부 설정', description: '가계부 정보와 구성원을 관리하세요.', path: '/settings/ledger', noIndex: true });

export default function SettingsLedgerPage() {
  return <LedgerSettingsView />;
}

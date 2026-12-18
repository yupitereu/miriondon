import { createRouteMetadata } from '../../route-metadata';

import { BudgetSettingsView } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '예산 설정', description: '가계부 예산과 분류별 한도를 설정하세요.', path: '/settings/budget', noIndex: true });

export default function SettingsBudgetPage() {
  return <BudgetSettingsView />;
}

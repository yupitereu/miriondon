import { createRouteMetadata } from '../../route-metadata';

import { FixedSettingsView, SettingsFrame } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '고정 수입', description: '반복되는 고정 수입 일정을 설정하세요.', path: '/income/fixed', noIndex: true });

export default function IncomeFixedPage() {
  return (
    <SettingsFrame>
      <FixedSettingsView section="income" />
    </SettingsFrame>
  );
}

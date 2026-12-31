import { createRouteMetadata } from '../../route-metadata';

import { FixedSettingsView, SettingsFrame } from '@/views/settings';

export const metadata = createRouteMetadata({ title: '고정 지출', description: '반복되는 고정 지출과 자동이체 일정을 설정하세요.', path: '/expenses/fixed', noIndex: true });

export default function ExpensesFixedPage() {
  return (
    <SettingsFrame>
      <FixedSettingsView section="expense" />
    </SettingsFrame>
  );
}

import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';
import { SettingsFrame } from '@/views/settings';
import { AppShellLoading } from '@/widgets/app-shell';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard fallback={<AppShellLoading activeNav="settings" title="가계부 설정" />}>
      <SettingsFrame>{children}</SettingsFrame>
    </AuthGuard>
  );
}

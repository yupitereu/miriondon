import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';
import { AppShellLoading } from '@/widgets/app-shell';

export default function SettlementLayout({ children }: { children: ReactNode }) {
  return <AuthGuard fallback={<AppShellLoading activeNav="settlement" title="월별 결산" />}>{children}</AuthGuard>;
}

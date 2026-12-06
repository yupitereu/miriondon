import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';

export default function SettlementLayout({ children }: { children: ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}

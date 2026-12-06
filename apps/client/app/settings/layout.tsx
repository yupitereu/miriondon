import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}

import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';
import { readProfileHint } from '@/shared/lib';
import { AppShellLoading } from '@/widgets/app-shell';

export const metadata: Metadata = {
  title: '결산',
  robots: { index: false, follow: false }
};

export default async function SettlementLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const profileHint = readProfileHint(cookieStore);

  return (
    <AuthGuard fallback={<AppShellLoading activeNav="settlement" title="월별 결산" profileHint={profileHint} />} profileHint={profileHint}>
      {children}
    </AuthGuard>
  );
}

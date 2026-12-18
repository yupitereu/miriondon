import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';
import { readProfileHint } from '@/shared/lib';
import { SettingsFrame } from '@/views/settings';
import { AppShellLoading } from '@/widgets/app-shell';

export const metadata: Metadata = {
  title: '가계부 설정',
  robots: { index: false, follow: false }
};

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const profileHint = readProfileHint(cookieStore);

  return (
    <AuthGuard fallback={<AppShellLoading activeNav="settings" title="가계부 설정" profileHint={profileHint} />} profileHint={profileHint}>
      <SettingsFrame>{children}</SettingsFrame>
    </AuthGuard>
  );
}

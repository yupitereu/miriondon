import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';
import { readProfileHint } from '@/shared/lib';
import { OnboardingShell } from '@/views/onboarding';

export const metadata: Metadata = {
  title: '가계부 초기 설정',
  description: '가계부 기본 정보, 구성원, 생활비 계좌를 설정하고 바로 시작하세요.',
  robots: { index: false, follow: false }
};

export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();

  return (
    <AuthGuard profileHint={readProfileHint(cookieStore)}>
      <OnboardingShell>{children}</OnboardingShell>
    </AuthGuard>
  );
}

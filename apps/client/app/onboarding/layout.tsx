import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { AuthGuard } from '@/features/auth-session';
import { OnboardingShell } from '@/views/onboarding';

export const metadata: Metadata = {
  title: '가계부 초기 설정 | 미리온돈',
  description: '가계부 기본 정보, 구성원, 생활비 계좌를 설정하고 바로 시작하세요.'
};

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <OnboardingShell>{children}</OnboardingShell>
    </AuthGuard>
  );
}

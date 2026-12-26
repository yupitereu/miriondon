import { createRouteMetadata } from '../../route-metadata';

import { OnboardingBasicView } from '@/views/onboarding';

export const metadata = createRouteMetadata({ title: '가계부 기본 정보', description: '가계부 이름과 기본 정보를 설정하세요.', path: '/onboarding/basic', noIndex: true });

export default function OnboardingBasicPage() {
  return <OnboardingBasicView />;
}

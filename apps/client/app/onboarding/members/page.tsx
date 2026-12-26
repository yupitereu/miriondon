import { createRouteMetadata } from '../../route-metadata';

import { OnboardingMembersView } from '@/views/onboarding';

export const metadata = createRouteMetadata({ title: '구성원 설정', description: '가계부를 함께 사용할 구성원을 설정하세요.', path: '/onboarding/members', noIndex: true });

export default function OnboardingMembersPage() {
  return <OnboardingMembersView />;
}

import { createRouteMetadata } from '../../route-metadata';

import { OnboardingAssetsView } from '@/views/onboarding';

export const metadata = createRouteMetadata({ title: '자산 등록', description: '생활비를 관리할 계좌와 카드를 등록하세요.', path: '/onboarding/assets', noIndex: true });

export default function OnboardingAssetsPage() {
  return <OnboardingAssetsView />;
}

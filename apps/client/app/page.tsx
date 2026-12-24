import { cookies } from 'next/headers';

import { createRouteMetadata, siteUrl } from './route-metadata';

import { readProfileHint, readSessionHint } from '@/shared/lib';
import { HomeView } from '@/views/home';

const homeDescription =
  '자동 연동 없이도 1원 오차 없이 맞추는 가계부. 카드값·할부 선결제·대납 미수금·고정지출을 미리 떼어 두고, 출금 전 계좌 잔액과 진짜 남은 예산만 정확히 계산해요.';

export const metadata = createRouteMetadata({
  title: '미리온돈 | 카드값·할부·순생활비 정산 가계부',
  description: homeDescription,
  path: '/',
  absoluteTitle: true
});

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: '미리온돈',
      alternateName: 'miriondon',
      url: siteUrl,
      logo: `${siteUrl}/icons/icon-512.png`,
      email: 'miriondon.support@gmail.com',
      description: homeDescription
    },
    {
      '@type': 'WebSite',
      name: '미리온돈',
      alternateName: 'miriondon',
      url: siteUrl,
      description: homeDescription,
      inLanguage: 'ko-KR'
    },
    {
      '@type': 'SoftwareApplication',
      name: '미리온돈',
      alternateName: 'miriondon',
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      url: siteUrl,
      description: homeDescription,
      inLanguage: 'ko-KR',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'KRW'
      }
    }
  ]
};

export default async function HomePage() {
  const cookieStore = await cookies();
  const hasSessionHint = readSessionHint(cookieStore);
  const profileHint = readProfileHint(cookieStore);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <HomeView hasSessionHint={hasSessionHint} profileHint={profileHint} />
    </>
  );
}
